# skills/qdrant-code/Makefile — self-service setup SSOT. Run make from here.
SHELL := /bin/bash
HERE := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(HERE)/..)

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
