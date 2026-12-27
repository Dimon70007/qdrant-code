from pathlib import Path

WATCHER = Path(__file__).resolve().parents[1] / "src/watcher.ts"


def test_watcher_enumerates_submodule_tracked_files():
    body = WATCHER.read_text(encoding="utf-8")
    assert "160000" in body
    assert "indexedPaths(join(root, link))" in body
    assert "chokidar.watch(cfg.repoRoot" not in body


def test_submodule_enumeration_is_guarded():
    body = WATCHER.read_text(encoding="utf-8")
    assert "catch" in body
    assert "join(" in body
