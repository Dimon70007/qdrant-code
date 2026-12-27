# skills/qdrant-code/Makefile — self-service setup SSOT. Run make from here.
SHELL := /bin/bash
HERE := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(HERE)/../..)

CONFIG ?= $(REPO_ROOT)/configs/rag/qdrant-code.json
PIN ?= $(REPO_ROOT)/configs/rag/qdrant-code.sha
ENV_FILE ?= $(REPO_ROOT)/.env
RAG_ARGS ?=
CONFIRM_CLEAR_INDEX ?=
CONFIRM_CLEAN_QDRANT_CODE ?=

# Explicit embedding parameters. No token, no mode selector.
EMBED_URL ?=
EMBED_KEY_ENV ?=
EMBED_MODEL ?=
EMBED_DIMENSIONS ?=

export CONFIG PIN ENV_FILE RAG_ARGS CONFIRM_CLEAR_INDEX CONFIRM_CLEAN_QDRANT_CODE
export EMBED_URL EMBED_KEY_ENV EMBED_MODEL EMBED_DIMENSIONS

.PHONY: preparellm
preparellm:
	@bash "$(HERE)/scripts/preparellm.sh"

FORK_URL ?= git@github.com:Dimon70007/qdrant-code.git
INSTALL_DIR ?= $(HOME)/.local/share/l2m-rag-mcp/qdrant-code
QDRANT_VOLUME ?= qdrant-code-storage
QDRANT_IMAGE ?= qdrant/qdrant:v1.12.3
NODE_BIN ?=
export FORK_URL INSTALL_DIR QDRANT_VOLUME QDRANT_IMAGE NODE_BIN REPO_ROOT

.PHONY: prepare install start stop stop-instance restart clean clear-index reindex test
prepare:
	@bash "$(HERE)/scripts/prepare.sh"
install:
	@bash "$(HERE)/scripts/install.sh"
start:
	@bash "$(HERE)/scripts/start.sh"
stop:
	@bash "$(HERE)/scripts/stop.sh"
stop-instance:
	@bash "$(HERE)/scripts/stop-instance.sh"
restart:
	@bash "$(HERE)/scripts/restart.sh"
clean:
	@bash "$(HERE)/scripts/clean.sh"
clear-index:
	@bash "$(HERE)/scripts/clear-index.sh"
reindex:
	@bash "$(HERE)/scripts/reindex.sh"
test:
	@command -v poetry >/dev/null || { echo "qdrant-code: ERROR: missing poetry"; exit 1; }
	@poetry -C "$(REPO_ROOT)" run pytest "$(HERE)/tests"/test_*.py
	@test -d "$(HERE)/node_modules" || { echo "qdrant-code: ERROR: missing node_modules (refusing silent vitest skip)"; exit 1; }
	@npm test
