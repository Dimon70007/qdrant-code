import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_lifecycle_verbs():
    text = (ROOT / "Makefile").read_text(encoding="utf-8")
    targets = set(re.findall(r"^([a-z][a-z-]*):", text, re.MULTILINE))
    assert targets == {
        "preparellm", "prepare", "install", "start", "stop", "stop-instance",
        "restart", "clean", "clear-index", "reindex", "test",
    }, targets
    assert "verify:" not in text and "initial-index:" not in text and "setup:" not in text


def test_responsibility_split():
    prepare = (ROOT / "scripts/prepare.sh").read_text(encoding="utf-8")
    install = (ROOT / "scripts/install.sh").read_text(encoding="utf-8")
    start = (ROOT / "scripts/start.sh").read_text(encoding="utf-8")
    stop = (ROOT / "scripts/stop.sh").read_text(encoding="utf-8")
    restart = (ROOT / "scripts/restart.sh").read_text(encoding="utf-8")
    assert "install-docker.sh" in prepare and "sudo" in prepare
    assert "docker run" not in prepare and "docker start" not in prepare
    assert "docker run" not in install
    common = (ROOT / "scripts/common.sh").read_text(encoding="utf-8")
    assert "run_verify_and_index" in start
    assert "scripts/verify.sh" in common and "scripts/initial-index.sh" in common
    assert "docker run" in start and "docker start" in start
    assert "docker stop" in stop and "docker restart" in restart


def test_install_docker_is_root_guarded_and_local():
    body = (ROOT / "scripts/install-docker.sh").read_text(encoding="utf-8")
    assert "id -u" in body and "-ne 0" in body
    assert "must be invoked with sudo" in body
    assert "apt-get" in body and "systemctl enable --now docker" in body
    assert "../../scripts" not in body and "l2m-sudo" not in body


def test_no_external_refs_in_submodule():
    for path in [ROOT / "Makefile", *sorted((ROOT / "scripts").glob("*.sh")),
                 ROOT / "scripts/initial-index.mjs"]:
        body = path.read_text(encoding="utf-8")
        assert "../../scripts" not in body and "l2m-sudo" not in body
        assert '"/home/' not in body and "'/home/" not in body
        assert not re.search(r"\bAKIA[0-9A-Z]{16}\b|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}", body)
