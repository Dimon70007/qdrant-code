from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SUB = ROOT
START = SUB / "scripts" / "start.sh"
CLEAN = SUB / "scripts" / "clean.sh"
MAKEFILE = SUB / "Makefile"
VOLUME = "qdrant-code-storage"


def test_makefile_declares_required_named_volume() -> None:
    text = MAKEFILE.read_text(encoding="utf-8")
    assert "QDRANT_VOLUME" in text
    assert VOLUME in text
    assert "qdrant_data" not in text
    assert "QDRANT_DATA_DIR" not in text


def test_start_mounts_named_volume_not_home_bind() -> None:
    body = START.read_text(encoding="utf-8")
    makefile = MAKEFILE.read_text(encoding="utf-8")
    assert VOLUME in makefile
    assert "QDRANT_VOLUME" in body
    assert "/qdrant/storage" in body
    assert "QDRANT_DATA_DIR" not in body
    assert ".local/share/qdrant-code/data" not in body
    assert 'mkdir -p "$QDRANT_DATA_DIR"' not in body
    assert "qdrant/qdrant:v1.12.3" in makefile
    assert "QDRANT_IMAGE" in body
    assert "127.0.0.1:6333:6333" in body
    assert "qdrant:latest" not in body
    assert "0.0.0.0:6333" not in body
    assert "-p 6333:6333" not in body
    assert "ollama" not in body
    assert "docker compose" not in body


def test_start_fails_closed_when_existing_container_is_not_named_volume() -> None:
    body = START.read_text(encoding="utf-8")
    assert "inspect" in body
    assert VOLUME in MAKEFILE.read_text(encoding="utf-8")
    assert "die" in body
    assert "docker start" in body


def test_clean_removes_named_volume_not_host_data_dir() -> None:
    body = CLEAN.read_text(encoding="utf-8")
    makefile = MAKEFILE.read_text(encoding="utf-8")
    assert VOLUME in makefile
    assert "QDRANT_VOLUME" in body
    assert "volume rm" in body
    assert "QDRANT_DATA_DIR" not in body
    assert ".local/share/qdrant-code/data" not in body
    assert "INSTALL_DIR" in body
    assert "mv" in body
    assert "CONFIRM_CLEAN_QDRANT_CODE" in body
    assert "clean: verified" in body
    assert "rm -rf" not in body
