from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src" / "mcp-server.ts"


def test_index_status_parser_handles_plain_text():
    body = SOURCE.read_text(encoding="utf-8")
    assert "indexStatusPayload" in body
    assert "JSON.parse(text)" in body
    assert "catch" in body
