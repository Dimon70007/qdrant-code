from pathlib import Path

INITIAL = Path(__file__).resolve().parents[1] / "scripts/initial-index.mjs"


def test_index_codebase_call_has_an_explicit_long_timeout():
    body = INITIAL.read_text(encoding="utf-8")
    assert "resetTimeoutOnProgress" in body
    assert "30 * 60 * 1000" in body


def test_timeout_is_set_on_the_index_call():
    body = INITIAL.read_text(encoding="utf-8")
    call = body.split('name: "index_codebase"', 1)[1]
    assert "timeout" in call
