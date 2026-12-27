from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "scripts/clean.sh"


def test_clean_supports_dry_run():
    body = CLEAN.read_text(encoding="utf-8")
    assert "is_dry_run" in body
    assert "dry-run: would" in body
