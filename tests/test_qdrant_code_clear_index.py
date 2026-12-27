import hashlib
import json
import os
import stat
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/clear-index.sh"


def _normalize_remote_url(url: str) -> str:
    if url.startswith("git@") and ":" in url:
        url = url.split(":", 1)[1]
    elif url.startswith(("http://", "https://")):
        url = url.split("/", 3)[-1]
    return url.removesuffix(".git")


def _collection_name(origin: str) -> str:
    digest = hashlib.md5(_normalize_remote_url(origin).encode("utf-8")).hexdigest()
    return f"code_{digest[:8]}"


def test_clear_index_script_is_guarded_and_targets_only_the_collection():
    body = (ROOT / "scripts/clear-index.sh").read_text(encoding="utf-8")
    assert "CONFIRM_CLEAR_INDEX" in body
    assert "collections/" in body and "DELETE" in body
    assert "sudo" not in body
    assert "rm -rf" not in body


def test_clear_index_sends_qdrant_api_key_header():
    body = (ROOT / "scripts/clear-index.sh").read_text(encoding="utf-8")
    assert "QDRANT_KEY_ENV" in body
    assert "read_env_value" in body
    assert "api-key:" in body
    assert "ENV_FILE" in body


def test_clear_index_is_exposed_in_submodule_makefile():
    sub = (ROOT / "Makefile").read_text(encoding="utf-8")
    assert "clear-index:" in sub


def test_clear_index_uses_upstream_origin_name_not_clone_id():
    body = (ROOT / "scripts/clear-index.sh").read_text(encoding="utf-8")
    collection_ts = (ROOT / "src/collection.ts").read_text(encoding="utf-8")
    assert "clone_id" not in body
    assert "origin}#${clone_id}" not in body
    assert "cloneId" not in collection_ts
    assert "normalizeRemoteUrl" in collection_ts


def _write_fake_curl(bin_dir: Path, log_path: Path, existing: set[str]) -> None:
    state = bin_dir / "collections.txt"
    state.write_text("\n".join(sorted(existing)) + ("\n" if existing else ""), encoding="utf-8")
    curl = bin_dir / "curl"
    curl.write_text(
        "#!/usr/bin/env bash\n"
        "set -euo pipefail\n"
        "method=GET\n"
        "url=\n"
        "while [[ $# -gt 0 ]]; do\n"
        "  case \"$1\" in\n"
        "    -X) method=\"$2\"; shift 2 ;;\n"
        "    -H|-o|-w|--connect-timeout|--max-time|--noproxy) shift 2 ;;\n"
        "    -sS|-s) shift ;;\n"
        "    *) url=\"$1\"; shift ;;\n"
        "  esac\n"
        "done\n"
        f"printf '%s %s\\n' \"$method\" \"$url\" >> '{log_path}'\n"
        "name=\"${url##*/}\"\n"
        f"state='{state}'\n"
        "if grep -qx \"$name\" \"$state\"; then code=200; else code=404; fi\n"
        "if [[ \"$method\" == DELETE && \"$code\" == 200 ]]; then\n"
        "  grep -vx \"$name\" \"$state\" > \"$state.next\" || true\n"
        "  mv \"$state.next\" \"$state\"\n"
        "fi\n"
        "printf '%s' \"$code\"\n",
        encoding="utf-8",
    )
    curl.chmod(curl.stat().st_mode | stat.S_IEXEC)


def _clear_env(tmp_path: Path, origin: str, existing: set[str]) -> tuple[dict[str, str], Path, Path]:
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run(["git", "init"], cwd=repo, check=True, capture_output=True)
    subprocess.run(["git", "remote", "add", "origin", origin], cwd=repo, check=True, capture_output=True)
    home = tmp_path / "home"
    snap_dir = home / ".qdrant-mcp" / "snapshots"
    snap_dir.mkdir(parents=True)
    collection = _collection_name(origin)
    snapshot = snap_dir / f"{collection}.json"
    snapshot.write_text("{}", encoding="utf-8")
    config = tmp_path / "qdrant-code.json"
    config.write_text(
        json.dumps({"QDRANT_URL": "http://127.0.0.1:6333", "QDRANT_KEY_ENV": "QDRANT_API_KEY"}),
        encoding="utf-8",
    )
    env_file = tmp_path / "env"
    env_file.write_text("QDRANT_API_KEY=EXAMPLE\n", encoding="utf-8")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    log_path = tmp_path / "curl.log"
    _write_fake_curl(bin_dir, log_path, existing)
    env = os.environ.copy()
    env.update(
        {
            "PATH": f"{bin_dir}{os.pathsep}{env['PATH']}",
            "HOME": str(home),
            "CONFIG": str(config),
            "ENV_FILE": str(env_file),
            "REPO_ROOT": str(repo),
            "CONFIRM_CLEAR_INDEX": "CLEAR-QDRANT-CODE-INDEX",
        }
    )
    return env, log_path, snapshot


def test_clear_index_deletes_live_origin_collection_snapshot_and_git_sibling(tmp_path: Path) -> None:
    origin = "ssh://git@git.example:20222/org/repo.git"
    collection = _collection_name(origin)
    git_collection = "git_" + collection.removeprefix("code_")
    env, log_path, snapshot = _clear_env(tmp_path, origin, {collection, git_collection})
    result = subprocess.run(
        ["bash", str(SCRIPT)], check=False, env=env, capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr
    log = log_path.read_text(encoding="utf-8")
    assert f"GET http://127.0.0.1:6333/collections/{collection}" in log
    assert f"DELETE http://127.0.0.1:6333/collections/{collection}" in log
    assert f"DELETE http://127.0.0.1:6333/collections/{git_collection}" in log
    assert "code_fc92ec99" not in log
    assert not snapshot.exists()
    assert "cleared" in result.stdout


def test_clear_index_fails_when_origin_collection_is_missing(tmp_path: Path) -> None:
    origin = "ssh://git@git.example:20222/org/repo.git"
    env, log_path, snapshot = _clear_env(tmp_path, origin, set())
    result = subprocess.run(
        ["bash", str(SCRIPT)], check=False, env=env, capture_output=True, text=True
    )
    assert result.returncode != 0
    assert "cleared" not in result.stdout
    assert snapshot.exists()
    log = log_path.read_text(encoding="utf-8") if log_path.exists() else ""
    assert "DELETE" not in log
