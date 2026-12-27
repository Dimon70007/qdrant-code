import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERIFY = ROOT / "scripts" / "verify.sh"


def _readyz_block():
    lines = VERIFY.read_text(encoding="utf-8").splitlines()
    end = next(
        i for i, line in enumerate(lines)
        if "Qdrant /readyz unreachable" in line
    )
    start = end
    while start > 0 and "OpenCode MCP entry missing" not in lines[start - 1]:
        start -= 1
    return "\n".join(lines[start:end + 1])


def _run_readyz(tmp_path, always_zero=False):
    bindir = tmp_path / "bin"
    bindir.mkdir()
    counter = tmp_path / "calls"
    fake_curl = bindir / "curl"
    fake_curl.write_text(
        "#!/usr/bin/env bash\n"
        'n=0\n'
        '[[ -f "$READYZ_COUNTER" ]] && n=$(cat "$READYZ_COUNTER")\n'
        'n=$((n + 1))\n'
        'echo "$n" > "$READYZ_COUNTER"\n'
        'if [[ -n "${READYZ_ALWAYS:-}" ]] || (( n < 3 )); then\n'
        "  printf '%s\\n' 000\n"
        "else\n"
        "  printf '%s\\n' 200\n"
        "fi\n",
        encoding="utf-8",
    )
    fake_curl.chmod(0o755)
    fake_sleep = bindir / "sleep"
    fake_sleep.write_text("#!/usr/bin/env bash\nexit 0\n", encoding="utf-8")
    fake_sleep.chmod(0o755)
    config = tmp_path / "config.json"
    config.write_text('{"QDRANT_URL": "http://127.0.0.1:6333"}\n', encoding="utf-8")
    probe = tmp_path / "probe.sh"
    probe.write_text(
        "#!/usr/bin/env bash\n"
        "set -euo pipefail\n"
        'die() { echo "ERROR: $*" >&2; exit 1; }\n'
        f"{_readyz_block()}\n",
        encoding="utf-8",
    )
    probe.chmod(0o755)
    env = dict(
        os.environ,
        PATH=f"{bindir}:{os.environ['PATH']}",
        CONFIG=str(config),
        READYZ_COUNTER=str(counter),
    )
    if always_zero:
        env["READYZ_ALWAYS"] = "1"
    return subprocess.run(
        ["bash", str(probe)], capture_output=True, text=True, env=env, check=False,
    ), counter


def test_readyz_waits_for_startup(tmp_path):
    result, counter = _run_readyz(tmp_path)
    assert result.returncode == 0, result.stderr
    assert int(counter.read_text(encoding="utf-8").strip()) >= 3


def test_readyz_fails_closed_when_never_ready(tmp_path):
    result, _ = _run_readyz(tmp_path, always_zero=True)
    assert result.returncode != 0
    assert "Qdrant /readyz unreachable" in result.stderr
