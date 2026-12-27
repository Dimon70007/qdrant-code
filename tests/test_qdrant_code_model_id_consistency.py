"""Guard against the embed model id drifting in library templates."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / "config.example.json"
README = ROOT / "README.md"

EXPECTED_MODEL = "code-embeddings"
OLD_MODEL = "qwen3-embedding:0.6b-fp16"


def test_config_example_uses_runtime_model():
    data = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    assert data["EMBEDDING_MODEL"] == EXPECTED_MODEL


def test_readme_documents_runtime_model():
    text = README.read_text(encoding="utf-8")
    assert f"| `EMBEDDING_MODEL` | `{EXPECTED_MODEL}` |" in text
    assert OLD_MODEL not in text


def test_no_stale_model_id_in_active_templates():
    for path in (EXAMPLE, README):
        assert OLD_MODEL not in path.read_text(encoding="utf-8"), path
