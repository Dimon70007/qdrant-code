import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMMON = ROOT / "scripts" / "common.sh"
PROBE = ROOT / "tests" / "fixtures" / "read_env_value_probe.sh"


def _read_value(tmp_path, line):
    env_file = tmp_path / "probe.env"
    env_file.write_text(line + "\n", encoding="utf-8")
    result = subprocess.run(
        ["bash", str(PROBE), str(COMMON), "EMBED_KEY", str(env_file)],
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


def test_single_quoted_env_value_is_unquoted(tmp_path):
    assert _read_value(tmp_path, "EMBED_KEY='REDACTED'") == "REDACTED"


def test_double_quoted_env_value_is_unquoted(tmp_path):
    assert _read_value(tmp_path, 'EMBED_KEY="REDACTED"') == "REDACTED"


def test_unquoted_env_value_is_unchanged(tmp_path):
    assert _read_value(tmp_path, "EMBED_KEY=REDACTED") == "REDACTED"
