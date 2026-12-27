from pathlib import Path

SUB = Path(__file__).resolve().parents[1]
STOP = SUB / "scripts/stop-instance.mjs"
SINGLETON = SUB / "src/singleton.ts"


def test_lock_absence_does_not_short_circuit_stop():
    text = STOP.read_text(encoding="utf-8")
    assert "if (!existsSync(lock))" not in text
    assert "discoverInstancePids" in text


def test_discovery_covers_both_platforms():
    text = STOP.read_text(encoding="utf-8")
    assert "/proc" in text and "ps" in text
    assert "SIGTERM" in text


def test_adapter_shares_the_same_discovery():
    text = SINGLETON.read_text(encoding="utf-8")
    assert "discoverInstancePids" in text
    assert "isQdrantCodeProcess" in text


def test_discovery_never_force_kills():
    for path in (STOP, SINGLETON):
        text = path.read_text(encoding="utf-8")
        assert "SIGKILL" not in text
        assert "pkill" not in text
        assert "killall" not in text
