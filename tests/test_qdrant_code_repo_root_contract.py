from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_adapter_requires_repo_root_env_not_process_cwd():
    index = (ROOT / "src/index.ts").read_text(encoding="utf-8")
    assert "process.env.REPO_ROOT" in index
    assert "missing REPO_ROOT" in index
    assert "loadConfig(process.env, process.cwd())" not in index


def test_register_clients_writes_repo_root_and_cwd():
    body = (ROOT / "scripts/register-clients.sh").read_text(encoding="utf-8")
    assert "REPO_ROOT" in body
    assert "cwd:" in body
    assert "missing REPO_ROOT" in body


def test_initial_index_passes_repo_root_to_adapter():
    body = (ROOT / "scripts/initial-index.mjs").read_text(encoding="utf-8")
    assert "REPO_ROOT:" in body
