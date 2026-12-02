"""Downloads the OPUS-MT checkpoints at pinned revisions and converts them.

Output: /models/<from>-<to>/ with the CTranslate2 model (int8) and the two
SentencePiece models (source.spm, target.spm) used to tokenise.
"""

import shutil
import subprocess
import sys
import time

from huggingface_hub import snapshot_download

# Helsinki-NLP OPUS-MT, Apache-2.0. Revisions are commits on huggingface.co:
# the image is rebuilt from exactly these files.
MODELS = {
    "it-en": ("Helsinki-NLP/opus-mt-it-en", "42556a0848fc726f4d27399f20b19ff6f01afe11"),
    "en-it": ("Helsinki-NLP/opus-mt-en-it", "be5a254d936f1a8c8da080406ca582a6615e6658"),
}

FILES = ["config.json", "generation_config.json", "tokenizer_config.json", "vocab.json",
         "source.spm", "target.spm", "pytorch_model.bin"]
ATTEMPTS = 3


def download(repo: str, revision: str, target: str) -> str:
    """snapshot_download, retried: huggingface.co failing for a moment must not
    fail the build. Files already downloaded are kept between attempts."""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            return snapshot_download(repo, revision=revision, local_dir=target, allow_patterns=FILES)
        except Exception as error:  # network errors come in many types
            if attempt == ATTEMPTS:
                raise
            wait = attempt * 20
            print(f"download of {repo} failed (attempt {attempt} of {ATTEMPTS}): {error}; "
                  f"retrying in {wait} s", file=sys.stderr)
            time.sleep(wait)
    raise AssertionError("unreachable")


for name, (repo, revision) in MODELS.items():
    source = download(repo, revision, f"/src/{name}")
    subprocess.run(
        ["ct2-transformers-converter", "--model", source, "--output_dir", f"/models/{name}",
         "--quantization", "int8"],
        check=True,
    )
    for spm in ("source.spm", "target.spm"):
        shutil.copy(f"{source}/{spm}", f"/models/{name}/{spm}")
    print(f"converted {repo}@{revision[:12]} -> /models/{name}", file=sys.stderr)
