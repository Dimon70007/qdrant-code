import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "install-docker.sh"


def test_apt_update_is_restricted_to_official_sources():
    body = SCRIPT.read_text(encoding="utf-8")
    assert "-o Dir::Etc::sourcelist" in body
    assert "-o Dir::Etc::sourceparts" in body
    assert "official" in body
    assert "--allow-insecure-repositories" not in body
    assert not re.search(r"^apt-get update\s*$", body, re.MULTILINE)
