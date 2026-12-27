from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BRIDGE = ROOT / "src" / "upstream-bridge.ts"
SERVER = ROOT / "src" / "mcp-server.ts"
INITIAL = ROOT / "scripts" / "initial-index.mjs"


def test_upstream_bridge_passes_onprogress_to_client() -> None:
    body = BRIDGE.read_text(encoding="utf-8")
    assert "onprogress" in body
    assert "callTool" in body
    assert "resetTimeoutOnProgress" in body


def test_mcp_server_forwards_progress_notifications() -> None:
    body = SERVER.read_text(encoding="utf-8")
    assert "progressToken" in body
    assert "notifications/progress" in body
    assert "onprogress" in body
    assert "sendNotification" in body


def test_initial_index_still_uses_mcp_onprogress_not_status_polling() -> None:
    body = INITIAL.read_text(encoding="utf-8")
    assert "onprogress" in body
    assert "index_codebase" in body
    assert "CodeIndexer" not in body
