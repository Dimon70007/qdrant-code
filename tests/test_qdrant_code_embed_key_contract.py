from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_initial_index_uses_named_embed_key():
    body = (ROOT / "scripts/initial-index.mjs").read_text(encoding="utf-8")
    assert "[cfg.EMBED_KEY_ENV]: token" in body
    assert "OPENAI_API_KEY: token" not in body


def test_client_configs_use_named_embed_key():
    body = (ROOT / "scripts/register-clients.sh").read_text(encoding="utf-8")
    assert '($keyenv):' in body
    assert "OPENAI_API_KEY:" not in body


def test_preparellm_requires_qdrant_key_env():
    body = (ROOT / "scripts/preparellm.sh").read_text(encoding="utf-8")
    assert "QDRANT_KEY_ENV" in body
    assert ".QDRANT_KEY_ENV = $qkeyenv" in body


def test_client_configs_use_named_qdrant_key():
    body = (ROOT / "scripts/register-clients.sh").read_text(encoding="utf-8")
    assert "QDRANT_KEY_ENV" in body
    assert "QDRANT_API_KEY:" not in body


def test_initial_index_passes_named_qdrant_key():
    body = (ROOT / "scripts/initial-index.mjs").read_text(encoding="utf-8")
    assert "[cfg.QDRANT_KEY_ENV]" in body
