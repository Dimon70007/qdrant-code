from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"


def test_prepare_does_not_probe_github():
    prepare = (SCRIPTS / "prepare.sh").read_text(encoding="utf-8")
    assert "git@github.com" not in prepare
    assert "ssh -o" not in prepare


def test_github_access_belongs_to_install():
    install = (SCRIPTS / "install.sh").read_text(encoding="utf-8")
    assert 'git clone "$FORK_URL"' in install
    assert 'git -C "$INSTALL_DIR" fetch' in install


def test_prepare_still_installs_dependencies():
    prepare = (SCRIPTS / "prepare.sh").read_text(encoding="utf-8")
    assert "install-docker.sh" in prepare
    assert "docker pull" in prepare
