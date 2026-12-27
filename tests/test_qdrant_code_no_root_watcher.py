from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SUB = ROOT


def test_watcher_tracks_only_project_files():
    body = (SUB / "src/watcher.ts").read_text(encoding="utf-8")
    assert "ls-files" in body
    assert "160000" in body
    assert "chokidar.watch(cfg.repoRoot" not in body
