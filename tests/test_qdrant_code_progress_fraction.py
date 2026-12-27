import json
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INITIAL = ROOT / "scripts" / "initial-index.mjs"
RENDER = ROOT / "tests" / "fixtures" / "render_qdrant_code_progress.mjs"
ELAPSED_MS = 79_000


def _node() -> str:
    node = shutil.which("node")
    assert node, "node is required to render initial-index progress"
    return node


def _render(progress: dict) -> str:
    result = subprocess.run(
        [_node(), str(RENDER), str(INITIAL), str(ELAPSED_MS), json.dumps(progress)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    return result.stdout.replace("\r", "")


def _percent(line: str) -> int:
    match = re.search(r"\] (\d+)% elapsed ", line)
    assert match, line
    return int(match.group(1))


def _filled(line: str) -> int:
    match = re.search(r"\[([#-]{20})\]", line)
    assert match, line
    return match.group(1).count("#")


def _format_duration(ms: float) -> str:
    total_sec = max(0, round(ms / 1000))
    minutes = total_sec // 60
    seconds = total_sec % 60
    if minutes > 0:
        return f"{minutes}m{seconds:02d}s"
    return f"{seconds}s"


def _remaining_for(done: int, total: int) -> str:
    pct = (done / total) * 100
    return _format_duration(ELAPSED_MS * (100 - pct) / pct)


def test_embedding_bar_uses_shown_chunk_fraction_not_weighted_mcp_percent() -> None:
    line = _render(
        {
            "progress": 42,
            "total": 100,
            "message": "[embedding] Generating embeddings 600/7469",
        }
    )
    assert "600/7469" in line
    assert _percent(line) == 8
    assert "42%" not in line
    assert _filled(line) == 2
    assert "elapsed 1m19s" in line
    assert f"remaining {_remaining_for(600, 7469)}" in line
    assert "remaining 1m49s" not in line


def test_chunking_bar_uses_shown_file_fraction() -> None:
    line = _render(
        {
            "progress": 20,
            "total": 100,
            "message": "[chunking] Chunking file 685/1370",
        }
    )
    assert "685/1370" in line
    assert _percent(line) == 50
    assert "20%" not in line
    assert _filled(line) == 10


def test_storing_bar_uses_shown_chunk_fraction() -> None:
    line = _render(
        {
            "progress": 85,
            "total": 100,
            "message": "[storing] Storing chunks 3734/7469",
        }
    )
    assert "3734/7469" in line
    assert _percent(line) == 50
    assert "85%" not in line
    assert _filled(line) == 10


def test_progress_still_comes_from_mcp_onprogress() -> None:
    body = INITIAL.read_text(encoding="utf-8")
    assert "onprogress: renderProgress" in body
    assert "index_codebase" in body
    assert "CodeIndexer" not in body
    assert 'name: "get_index_status"' in body
    assert "setInterval" not in body
