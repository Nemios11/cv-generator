"""Downloads the OPUS-MT checkpoints at pinned revisions and converts them.

Output: /models/<from>-<to>/ with the CTranslate2 model (int8) and the two
SentencePiece models (source.spm, target.spm) used to tokenise.
"""

import shutil
import subprocess
import sys

from huggingface_hub import snapshot_download

# Helsinki-NLP OPUS-MT, Apache-2.0. Revisions are commits on huggingface.co:
# the image is rebuilt from exactly these files.
MODELS = {
    "it-en": ("Helsinki-NLP/opus-mt-it-en", "42556a0848fc726f4d27399f20b19ff6f01afe11"),
    "en-it": ("Helsinki-NLP/opus-mt-en-it", "be5a254d936f1a8c8da080406ca582a6615e6658"),
}

for name, (repo, revision) in MODELS.items():
    source = snapshot_download(
        repo,
        revision=revision,
        local_dir=f"/src/{name}",
        allow_patterns=["config.json", "generation_config.json", "tokenizer_config.json", "vocab.json",
                        "source.spm", "target.spm", "pytorch_model.bin"],
    )
    subprocess.run(
        ["ct2-transformers-converter", "--model", source, "--output_dir", f"/models/{name}",
         "--quantization", "int8"],
        check=True,
    )
    for spm in ("source.spm", "target.spm"):
        shutil.copy(f"{source}/{spm}", f"/models/{name}/{spm}")
    print(f"converted {repo}@{revision[:12]} -> /models/{name}", file=sys.stderr)
