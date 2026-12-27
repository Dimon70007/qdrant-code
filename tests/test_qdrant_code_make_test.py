from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_makefile_has_pytest_target() -> None:
    text = (ROOT / "Makefile").read_text(encoding="utf-8")
    assert "\ntest:" in text or text.startswith("test:")
    assert "pytest" in text
    assert 'tests"/test_*.py' in text or "tests/test_" in text
    assert "../../scripts" not in text
    assert "run-tests.sh" not in text


def test_vitest_is_not_removed() -> None:
    pkg = (ROOT / "package.json").read_text(encoding="utf-8")
    assert '"test": "vitest run"' in pkg
    makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
    if "npm test" in makefile or "vitest" in makefile:
        assert "node_modules" in makefile
