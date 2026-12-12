# skills/qdrant-code/Makefile — self-service setup SSOT. Run make from here.
SHELL := /bin/bash
HERE := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(HERE)/../..)

CONFIG ?= $(REPO_ROOT)/configs/rag/qdrant-code.json
PIN ?= $(REPO_ROOT)/configs/rag/qdrant-code.sha
ENV_FILE ?= $(REPO_ROOT)/.env
RAG_ARGS ?=

# Explicit embedding parameters. No token, no mode selector.
EMBED_URL ?=
EMBED_KEY_ENV ?=
EMBED_MODEL ?=
EMBED_DIMENSIONS ?=

export CONFIG PIN ENV_FILE RAG_ARGS
export EMBED_URL EMBED_KEY_ENV EMBED_MODEL EMBED_DIMENSIONS

.PHONY: preparellm
preparellm:
	@bash "$(HERE)/scripts/preparellm.sh"

FORK_URL ?= git@github.com:Dimon70007/qdrant-code.git
INSTALL_DIR ?= $(HOME)/.local/share/l2m-rag-mcp/qdrant-code
QDRANT_DATA_DIR ?= $(HOME)/.local/share/qdrant-code/data
QDRANT_IMAGE ?= qdrant/qdrant:v1.12.3
NODE_BIN ?=
export FORK_URL INSTALL_DIR QDRANT_DATA_DIR QDRANT_IMAGE NODE_BIN REPO_ROOT

.PHONY: prepare install verify initial-index setup clean
prepare:
	@bash "$(HERE)/scripts/prepare.sh"
install:
	@bash "$(HERE)/scripts/install.sh"
verify:
	@bash "$(HERE)/scripts/verify.sh"
initial-index:
	@bash "$(HERE)/scripts/initial-index.sh"
setup: preparellm prepare install verify initial-index
	@echo "qdrant-code: setup complete (RAG_ARGS=$(RAG_ARGS))"
clean:
	@bash "$(HERE)/scripts/clean.sh"
