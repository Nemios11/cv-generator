"""Machine translation Italian <-> English for CV texts (ADR 0009).

A small HTTP service on the internal network of an environment. Only the API
calls it; it never stores or logs the texts it receives.

    GET  /health                      200 when both models are loaded
    POST /translate                   {"from": "it", "to": "en", "texts": ["...", ...]}
                                      -> {"texts": ["...", ...]} (same order and length)

Models: OPUS-MT (Helsinki-NLP, Apache-2.0) converted to CTranslate2 int8 at
image build time (see Containerfile). Standard library HTTP server: no web
framework to keep the image small.
"""

from __future__ import annotations

import json
import os
import re
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LANGUAGES = ("it", "en")
MAX_TEXTS = 300
MAX_TEXT_LENGTH = 5_000
MAX_TOTAL_LENGTH = 60_000
MAX_BODY_BYTES = 512 * 1024

# A sentence ends with . ! ? (optionally followed by a closing quote or
# bracket); group 1 is the whitespace before the next sentence. Abbreviations
# may be split too: the pieces are translated apart and joined back the same way.
_SENTENCE_END = re.compile(r"(?<=[.!?])[\"'”’)\]]?(\s+)")


def split_text(text: str) -> list[tuple[str, str]]:
    """Splits a text into (segment, separator) pairs; joining them gives the text back.

    Lines are kept apart (CV summaries use blank lines between paragraphs), and
    each line is split into sentences, which the models translate best.
    """
    pieces: list[tuple[str, str]] = []
    lines = text.split("\n")
    for i, line in enumerate(lines):
        newline = "\n" if i < len(lines) - 1 else ""
        start = 0
        for match in _SENTENCE_END.finditer(line):
            pieces.append((line[start : match.start(1)], match.group(1)))
            start = match.end()
        pieces.append((line[start:], newline))
    return pieces


def join_text(pieces: list[tuple[str, str]]) -> str:
    return "".join(segment + separator for segment, separator in pieces)


def validate(body: object) -> tuple[str, str, list[str]]:
    """The request fields, or ValueError with a message safe to return (no user text)."""
    if not isinstance(body, dict):
        raise ValueError("the body must be a JSON object")
    source, target, texts = body.get("from"), body.get("to"), body.get("texts")
    if source not in LANGUAGES or target not in LANGUAGES or source == target:
        raise ValueError('"from" and "to" must be "it" and "en" or "en" and "it"')
    if not isinstance(texts, list) or not all(isinstance(t, str) for t in texts):
        raise ValueError('"texts" must be a list of strings')
    if len(texts) > MAX_TEXTS:
        raise ValueError(f"at most {MAX_TEXTS} texts")
    if any(len(t) > MAX_TEXT_LENGTH for t in texts):
        raise ValueError(f"each text must be at most {MAX_TEXT_LENGTH} characters")
    if sum(len(t) for t in texts) > MAX_TOTAL_LENGTH:
        raise ValueError(f"at most {MAX_TOTAL_LENGTH} characters in total")
    return source, target, texts


class Engine:
    """One CTranslate2 model per direction, with its SentencePiece tokenizers."""

    def __init__(self, models_dir: str, threads: int) -> None:
        import ctranslate2
        import sentencepiece

        self._models = {}
        for source, target in (("it", "en"), ("en", "it")):
            path = os.path.join(models_dir, f"{source}-{target}")
            self._models[(source, target)] = (
                ctranslate2.Translator(path, device="cpu", inter_threads=1, intra_threads=threads),
                sentencepiece.SentencePieceProcessor(model_file=os.path.join(path, "source.spm")),
                sentencepiece.SentencePieceProcessor(model_file=os.path.join(path, "target.spm")),
            )

    def translate(self, source: str, target: str, texts: list[str]) -> list[str]:
        translator, encoder, decoder = self._models[(source, target)]
        split = [split_text(t) for t in texts]
        segments = [seg for pieces in split for seg, _ in pieces if seg.strip()]
        translated: dict[str, str] = {}
        unique = list(dict.fromkeys(segments))
        if unique:
            batch = [encoder.encode(s, out_type=str) + ["</s>"] for s in unique]
            results = translator.translate_batch(
                batch, beam_size=4, max_input_length=512, max_decoding_length=512, max_batch_size=32
            )
            for segment, result in zip(unique, results):
                translated[segment] = decoder.decode(result.hypotheses[0])
        out = []
        for pieces in split:
            out.append(join_text([(translated.get(seg, seg) if seg.strip() else seg, sep) for seg, sep in pieces]))
        return out


def make_handler(engine: Engine | None):
    class Handler(BaseHTTPRequestHandler):
        server_version = "cv-translator"
        sys_version = ""

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            # Method, path and status only: never the texts (personal data).
            sys.stderr.write("%s %s\n" % (self.command, args[1] if len(args) > 1 else ""))

        def _send(self, status: HTTPStatus, payload: dict) -> None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/health":
                ready = engine is not None
                self._send(HTTPStatus.OK if ready else HTTPStatus.SERVICE_UNAVAILABLE, {"status": "UP" if ready else "DOWN"})
            else:
                self._send(HTTPStatus.NOT_FOUND, {"error": "not found"})

        def do_POST(self) -> None:  # noqa: N802
            if self.path != "/translate":
                self._send(HTTPStatus.NOT_FOUND, {"error": "not found"})
                return
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_BODY_BYTES:
                self._send(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "body missing or too large"})
                return
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except ValueError:  # also UnicodeDecodeError and JSONDecodeError
                self._send(HTTPStatus.BAD_REQUEST, {"error": "invalid JSON"})
                return
            try:
                source, target, texts = validate(body)
            except ValueError as e:
                self._send(HTTPStatus.BAD_REQUEST, {"error": str(e)})
                return
            if engine is None:
                self._send(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "models not loaded"})
                return
            self._send(HTTPStatus.OK, {"texts": engine.translate(source, target, texts)})

    return Handler


def main() -> None:
    port = int(os.environ.get("PORT", "8090"))
    engine = Engine(os.environ.get("MODELS_DIR", "/models"), int(os.environ.get("THREADS", "2")))
    server = ThreadingHTTPServer(("0.0.0.0", port), make_handler(engine))
    sys.stderr.write(f"cv-translator listening on {port}\n")
    server.serve_forever()


if __name__ == "__main__":
    main()
