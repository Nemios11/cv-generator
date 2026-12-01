"""Tests of the parts that need no model: splitting, validation, HTTP handling.

Run with: python -m unittest -v  (also during the image build).
"""

import json
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import server


class FakeEngine:
    """Upper-cases each segment, recording what it was asked to translate."""

    def __init__(self):
        self.calls = []

    def translate(self, source, target, texts):
        self.calls.append((source, target, texts))
        return [server.join_text([(s.upper(), sep) for s, sep in server.split_text(t)]) for t in texts]


class SplitTest(unittest.TestCase):
    def test_joining_the_pieces_gives_the_text_back(self):
        for text in ["", "Uno.", "Uno. Due!  Tre?\n\nQuattro (cinque.) Sei", "a\nb\n", " spazio iniziale. "]:
            self.assertEqual(server.join_text(server.split_text(text)), text)

    def test_sentences_and_lines_are_separate_segments(self):
        segments = [s for s, _ in server.split_text("Primo punto. Secondo punto!\nRiga due")]
        self.assertEqual(segments, ["Primo punto.", "Secondo punto!", "Riga due"])

    def test_closing_quotes_stay_with_their_sentence(self):
        segments = [s for s, _ in server.split_text('Ha detto "bene." Poi basta.')]
        self.assertEqual(segments, ['Ha detto "bene."', "Poi basta."])


class ValidateTest(unittest.TestCase):
    def test_accepts_a_valid_request(self):
        self.assertEqual(server.validate({"from": "it", "to": "en", "texts": ["ciao"]}), ("it", "en", ["ciao"]))

    def test_rejects_bad_languages_and_shapes(self):
        for body in [
            [],
            {"from": "it", "to": "it", "texts": []},
            {"from": "de", "to": "en", "texts": []},
            {"from": "it", "to": "en", "texts": "ciao"},
            {"from": "it", "to": "en", "texts": [1]},
            {"from": "it", "to": "en", "texts": ["x"] * (server.MAX_TEXTS + 1)},
            {"from": "it", "to": "en", "texts": ["x" * (server.MAX_TEXT_LENGTH + 1)]},
            {"from": "it", "to": "en", "texts": ["x" * 5_000] * 13},
        ]:
            with self.assertRaises(ValueError, msg=str(body)[:60]):
                server.validate(body)

    def test_error_messages_never_contain_the_texts(self):
        with self.assertRaises(ValueError) as error:
            server.validate({"from": "it", "to": "en", "texts": ["dato personale " * 400]})
        self.assertNotIn("dato personale", str(error.exception))


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = FakeEngine()
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.make_handler(cls.engine))
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def post(self, payload, raw=None):
        data = raw if raw is not None else json.dumps(payload).encode()
        request = urllib.request.Request(f"{self.base}/translate", data=data, method="POST",
                                         headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_health(self):
        with urllib.request.urlopen(f"{self.base}/health") as response:
            self.assertEqual(json.loads(response.read()), {"status": "UP"})

    def test_translates_in_order(self):
        status, body = self.post({"from": "it", "to": "en", "texts": ["uno. due", "", "tre"]})
        self.assertEqual(status, 200)
        self.assertEqual(body, {"texts": ["UNO. DUE", "", "TRE"]})

    def test_bad_requests_are_400(self):
        self.assertEqual(self.post(None, raw=b"{not json")[0], 400)
        self.assertEqual(self.post({"from": "it", "to": "fr", "texts": []})[0], 400)

    def test_unknown_paths_are_404(self):
        with self.assertRaises(urllib.error.HTTPError) as error:
            urllib.request.urlopen(f"{self.base}/other")
        self.assertEqual(error.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
