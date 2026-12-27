from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = ROOT / "scripts/start.sh"
COMMON = ROOT / "scripts/common.sh"


def test_start_redirects_adapter_logs_to_project_file():
    start = START.read_text(encoding="utf-8")
    common = COMMON.read_text(encoding="utf-8")
    assert "run_verify_and_index" in start
    assert "logs/qdrant-code/start.log" in common
    assert ">> \"$log_file\" 2>&1" in common
    assert "2>> \"$log_file\"" in common
    assert "tail -n" in common
