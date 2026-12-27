from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src" / "upstream-bridge.ts"


def test_upstream_entry_resolves_from_the_adapter_package():
    body = SOURCE.read_text(encoding="utf-8")
    assert "createRequire(import.meta.url)" in body
    assert 'join(repoRoot, "package.json")' not in body
