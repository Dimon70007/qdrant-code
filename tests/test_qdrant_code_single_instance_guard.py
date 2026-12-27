import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
SINGLETON = SRC / "singleton.ts"
INDEX = SRC / "index.ts"


def test_singleton_module_exists():
    assert SINGLETON.is_file(), "adapter needs a single-instance guard module"


def test_guard_is_acquired_before_watcher_and_server():
    text = INDEX.read_text(encoding="utf-8")
    assert "acquireInstance(" in text
    assert "await acquireInstance(" in text
    for later in ("startWatcher(", "createServer(", "await client.connect("):
        assert text.index("acquireInstance(") < text.index(later)


def test_lock_is_a_pid_file_with_config_fingerprint():
    text = SINGLETON.read_text(encoding="utf-8")
    for needle in (
        "logs", "qdrant-code", "instance.lock", "process.pid",
        "fingerprint", "process.kill", "SIGTERM", "unlinkSync",
    ):
        assert needle in text


def test_guard_never_uses_unsafe_process_commands():
    text = SINGLETON.read_text(encoding="utf-8")
    for needle in ("SIGKILL", "pkill", "killall", "sudo"):
        assert needle not in text
    assert not re.search(r"kill\s*-\s*9", text)


def test_submodule_exposes_stop_instance_verb():
    text = (ROOT / "Makefile").read_text(encoding="utf-8")
    assert "stop-instance:" in text
    assert "stop-instance.sh" in text
