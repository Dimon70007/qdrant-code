from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = ROOT / "scripts" / "start.sh"
INITIAL = ROOT / "scripts" / "initial-index.mjs"
REINDEX = ROOT / "scripts" / "reindex.sh"
SUB_MAKE = ROOT / "Makefile"


def test_initial_index_uses_mcp_onprogress_not_status_polling() -> None:
    body = INITIAL.read_text(encoding="utf-8")
    assert "onprogress" in body
    assert "index_codebase" in body
    assert "get_index_status" in body
    assert "CodeIndexer" not in body
    assert "elapsed" in body
    assert "remaining" in body
    assert "%" in body or "percent" in body.lower() or "pct" in body


def test_start_keeps_index_progress_on_terminal_and_logs_to_file() -> None:
    start = START.read_text(encoding="utf-8")
    common = (ROOT / "scripts" / "common.sh").read_text(encoding="utf-8")
    reindex = REINDEX.read_text(encoding="utf-8")
    assert "run_verify_and_index" in start
    assert "run_verify_and_index" in reindex
    assert "logs/qdrant-code/start.log" in common
    assert "tail -n" in common
    assert 'run_logged bash "$HERE/scripts/initial-index.sh"' not in start
    assert "scripts/initial-index.sh" in common
    assert 'bash "$HERE/scripts/initial-index.sh" 2>> "$log_file"' in common
    assert 'bash "$HERE/scripts/initial-index.sh" >> "$log_file"' not in common


def test_submodule_exposes_reindex_without_wiping() -> None:
    makefile = SUB_MAKE.read_text(encoding="utf-8")
    assert "reindex:" in makefile
    assert "scripts/reindex.sh" in makefile
    body = REINDEX.read_text(encoding="utf-8")
    assert "set -euo pipefail" in body
    assert "run_verify_and_index" in body
    common = (ROOT / "scripts" / "common.sh").read_text(encoding="utf-8")
    assert "scripts/initial-index.sh" in common
    assert "CONFIRM_CLEAR_INDEX" not in body
    assert "DELETE" not in body
    assert "collections/" not in body
    assert "sudo" not in body
    assert "../../scripts" not in body
    assert "l2m-sudo" not in body
