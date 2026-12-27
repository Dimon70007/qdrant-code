from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = ROOT / "scripts/start.sh"


def test_container_is_detached_and_survives_reboot():
    body = START.read_text(encoding="utf-8")
    assert "docker run -d" in body
    assert "--restart unless-stopped" in body
    assert "docker update --restart unless-stopped" in body
