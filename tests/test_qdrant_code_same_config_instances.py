from pathlib import Path

SUB = Path(__file__).resolve().parents[1]
SINGLETON = SUB / "src/singleton.ts"
README = SUB / "README.md"


def test_same_config_instances_are_not_refused():
    text = SINGLETON.read_text(encoding="utf-8")
    assert "refusing duplicate" not in text
    assert '"claim" | "takeover"' in text or "LockDecision" in text


def test_readme_explains_coexisting_clients():
    text = README.read_text(encoding="utf-8")
    assert "Cursor" in text and "OpenCode" in text
    assert "отпечат" in text
