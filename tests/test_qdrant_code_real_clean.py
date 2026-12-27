from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "scripts/clean.sh"


def test_clean_is_guarded_real_and_verified():
    body = CLEAN.read_text(encoding="utf-8")
    assert "CONFIRM_CLEAN_QDRANT_CODE" in body
    assert "rm qdrant-code" in body
    assert "INSTALL_DIR" in body
    assert "mv" in body
    assert "volume rm" in body
    assert "QDRANT_VOLUME" in body
    assert "QDRANT_DATA_DIR" not in body
    assert "clean: verified" in body
    assert "rm -rf" not in body
