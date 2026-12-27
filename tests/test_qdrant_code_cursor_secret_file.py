import json
import os
import shutil
import stat
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PIN = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"


def test_cursor_mcp_reads_keys_from_file_beside_mcp_json():
    body = (ROOT / "scripts/register-clients.sh").read_text(encoding="utf-8")
    assert "$HOME/.cursor/qdrant-code.env" in body
    assert "--arg envfile \"$ENV_FILE\"" not in body
    assert "${env:" not in body


def test_clean_removes_cursor_secret_file():
    body = (ROOT / "scripts/clean.sh").read_text(encoding="utf-8")
    assert "$HOME/.cursor/qdrant-code.env" in body


def test_install_verifies_copied_secret_files():
    body = (ROOT / "scripts/install.sh").read_text(encoding="utf-8")
    assert "$HOME/.cursor/qdrant-code.env" in body
    assert "$HOME/.config/opencode/secrets/embedllm-master-key" in body
    assert "$HOME/.config/opencode/secrets/qdrant-api-key" in body


def test_register_clients_requires_both_keys_from_env_file():
    body = (ROOT / "scripts/register-clients.sh").read_text(encoding="utf-8")
    assert 'missing $qdrant_key_env in $ENV_FILE' in body
    assert "|| true" not in body


def test_register_clients_writes_cursor_env_beside_mcp_json(tmp_path, monkeypatch):
    home = tmp_path / "home"
    home.mkdir()
    repo = tmp_path / "repo"
    repo.mkdir()
    install = tmp_path / "install" / "build"
    install.mkdir(parents=True)
    (install / "index.js").write_text("export {}\n", encoding="utf-8")
    config = tmp_path / "config.json"
    config.write_text(json.dumps({
        "QDRANT_URL": "http://127.0.0.1:6333",
        "EMBEDDING_BASE_URL": "http://127.0.0.1:4010/v1",
        "EMBEDDING_MODEL": "code-embeddings",
        "EMBEDDING_DIMENSIONS": 1024,
        "RAG_DEBOUNCE_MS": 5000,
        "RAG_MAX_QUEUE_MS": 20000,
        "EMBED_KEY_ENV": "EMBEDLLM_MASTER_KEY",
        "QDRANT_KEY_ENV": "QDRANT_API_KEY",
    }), encoding="utf-8")
    pin = tmp_path / "pin.sha"
    pin.write_text(PIN + "\n", encoding="utf-8")
    env_file = tmp_path / "project.env"
    env_file.write_text(
        "EMBEDLLM_MASTER_KEY=REDACTED\nQDRANT_API_KEY=EXAMPLE\n",
        encoding="utf-8",
    )
    node = os.environ.get("NODE_BIN") or shutil.which("node")
    assert node, "missing node for register-clients detect_node"
    monkeypatch.setenv("HOME", str(home))
    result = subprocess.run(
        ["bash", str(ROOT / "scripts/register-clients.sh")],
        capture_output=True,
        text=True,
        check=False,
        env={
            **os.environ,
            "HOME": str(home),
            "REPO_ROOT": str(repo),
            "CONFIG": str(config),
            "PIN": str(pin),
            "ENV_FILE": str(env_file),
            "INSTALL_DIR": str(install.parent),
            "NODE_BIN": node,
        },
    )
    assert result.returncode == 0, result.stderr
    cursor_env = home / ".cursor" / "qdrant-code.env"
    mcp = json.loads((home / ".cursor" / "mcp.json").read_text(encoding="utf-8"))
    entry = mcp["mcpServers"]["qdrant-code"]
    assert entry["envFile"] == str(cursor_env)
    assert entry["envFile"] != str(env_file)
    assert "EMBEDLLM_MASTER_KEY" not in entry["env"]
    assert "QDRANT_API_KEY" not in entry["env"]
    mcp_text = (home / ".cursor" / "mcp.json").read_text(encoding="utf-8")
    assert "REDACTED" not in mcp_text
    assert "EXAMPLE" not in mcp_text
    assert cursor_env.is_file()
    mode = stat.S_IMODE(cursor_env.stat().st_mode)
    assert mode == 0o600
    secret_names = {
        line.split("=", 1)[0]
        for line in cursor_env.read_text(encoding="utf-8").splitlines()
        if line.strip()
    }
    assert secret_names == {"EMBEDLLM_MASTER_KEY", "QDRANT_API_KEY"}
    oc_embed = home / ".config" / "opencode" / "secrets" / "embedllm-master-key"
    oc_qdrant = home / ".config" / "opencode" / "secrets" / "qdrant-api-key"
    assert oc_embed.is_file() and oc_qdrant.is_file()
    assert stat.S_IMODE(oc_embed.stat().st_mode) == 0o600
    assert stat.S_IMODE(oc_qdrant.stat().st_mode) == 0o600
