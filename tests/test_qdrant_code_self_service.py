import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_preparellm_verb_and_explicit_interfaces():
    text = (ROOT / "Makefile").read_text(encoding="utf-8")
    for needle in ("CONFIG ?=", "PIN ?=", "ENV_FILE ?=", "RAG_ARGS ?=",
                   "EMBED_URL ?=", "EMBED_KEY_ENV ?=", "EMBED_MODEL ?=",
                   "EMBED_DIMENSIONS ?=", "preparellm:"):
        assert needle in text
    assert "local/cloud" not in text
    assert "EMBED_KEY=" not in text  # token never in Make arguments


def test_config_and_pin_examples_are_templates_only():
    cfg = json.loads((ROOT / "config.example.json").read_text(encoding="utf-8"))
    for key in ("QDRANT_URL", "EMBEDDING_BASE_URL", "EMBEDDING_MODEL",
                "EMBEDDING_DIMENSIONS", "RAG_DEBOUNCE_MS", "RAG_MAX_QUEUE_MS",
                "EMBED_KEY_ENV"):
        assert cfg.get(key) not in (None, "")
    assert cfg["RAG_DEBOUNCE_MS"] == 5000 and cfg["RAG_MAX_QUEUE_MS"] == 20000
    assert cfg["RAG_MAX_QUEUE_MS"] > cfg["RAG_DEBOUNCE_MS"]
    pin = (ROOT / "qdrant-code.sha.example").read_text(encoding="utf-8").strip()
    assert re.fullmatch(r"[0-9a-f]{40}", pin)


def test_preparellm_is_fail_closed_and_dry_run_is_read_only(tmp_path):
    script = (ROOT / "scripts" / "preparellm.sh").read_text(encoding="utf-8")
    for needle in ("missing $name", "missing $EMBED_KEY_ENV in", "/models", "is_dry_run"):
        assert needle in script
    assert 'echo "$token"' not in script and "printf '%s' \"$token\"" not in script
    assert re.search(r"curl .*-o /dev/null -w '%\{http_code\}'", script)


def test_all_verbs_and_setup_order():
    text = (ROOT / "Makefile").read_text(encoding="utf-8")
    for verb in ("preparellm", "prepare", "install", "start", "stop", "restart", "clean", "clear-index", "reindex"):
        assert f"{verb}:" in text
    for removed in ("verify:", "initial-index:", "setup:"):
        assert removed not in text
    assert "RAG_ARGS" in text


def test_dry_run_and_clean_boundaries():
    scripts = ROOT / "scripts"
    for name in ("preparellm", "prepare", "install", "start", "stop", "restart", "clean", "clear-index", "reindex"):
        body = (scripts / f"{name}.sh").read_text(encoding="utf-8")
        assert "set -euo pipefail" in body
    clean = (scripts / "clean.sh").read_text(encoding="utf-8")
    assert "CONFIRM_CLEAN_QDRANT_CODE" in clean
    assert "clean: verified" in clean
    assert "rm -rf" not in clean
    assert "rm qdrant-code" in clean
    assert "is_dry_run" in (scripts / "prepare.sh").read_text(encoding="utf-8")


def test_no_secrets_or_absolute_paths_in_versioned_files():
    for path in [ROOT / "Makefile", *sorted((ROOT / "scripts").glob("*.sh")),
                 ROOT / "scripts" / "initial-index.mjs"]:
        body = path.read_text(encoding="utf-8")
        assert not re.search(r"\bAKIA[0-9A-Z]{16}\b|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}", body)
        assert '"/home/' not in body and "'/home/" not in body
        assert "FORK_SHA=" not in body  # pin is read from PIN, never hardcoded
        assert not re.search(r"print\(.*(token|key|secret)", body, re.IGNORECASE)


def test_agent_skill_is_a_thin_wrapper():
    skill = (ROOT / "SKILL.md").read_text(encoding="utf-8")
    assert "make preparellm" in skill and "make start" in skill and "EMBED_KEY_ENV" in skill
    assert "npm ci" not in skill  # no install logic in the agent wrapper
