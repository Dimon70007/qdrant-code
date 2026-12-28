import { describe, expect, it } from "vitest";
import { loadConfig, collectionName } from "../src/config.js";

const root = process.cwd();

const base = {
  QDRANT_URL: "http://127.0.0.1:6333",
  EMBEDLLM_BASE_URL: "http://embedllm.invalid:4010/v1",
  EMBEDDING_MODEL: "qwen3-embedding:0.6b-fp16",
  EMBEDDING_DIMENSIONS: "1024",
  EMBED_KEY_ENV: "EMBEDLLM_MASTER_KEY",
  FORK_SHA: "bcd08b7f8a2b3344104ef26aefb1ca14457a8bf4",
  NODE_BIN: "/opt/node/bin/node",
  RAG_DEBOUNCE_MS: "5000",
  RAG_MAX_QUEUE_MS: "20000",
};

describe("loadConfig", () => {
  it("reads explicit required fields", () => {
    const cfg = loadConfig(base, root);
    expect(cfg.embedDimensions).toBe(1024);
    expect(cfg.debounceMs).toBe(5000);
    expect(cfg.collection).toMatch(/^code_[0-9a-f]{8}$/);
  });

  it("fails closed when the model is missing", () => {
    const { EMBEDDING_MODEL: _drop, ...rest } = base;
    expect(() => loadConfig(rest, root)).toThrow("EMBEDDING_MODEL");
  });

  it("names the collection from the normalized origin, not the clone path", () => {
    expect(collectionName("ssh://git@host/o/r.git")).toBe(collectionName("ssh://git@host/o/r"));
    expect(collectionName("https://github.com/org/repo.git")).toBe(collectionName("https://github.com/org/repo"));
    expect(collectionName("git@github.com:org/repo.git")).toBe(collectionName("https://github.com/org/repo"));
    expect(collectionName("ssh://git@host/o/r.git")).not.toBe(collectionName("ssh://git@host/o/other.git"));
  });

  it("rejects maxQueueMs <= debounceMs", () => {
    expect(() => loadConfig({ ...base, RAG_MAX_QUEUE_MS: "400" }, root))
      .toThrow("RAG_MAX_QUEUE_MS must be greater than RAG_DEBOUNCE_MS");
  });

  it("fails closed when the env var name is missing", () => {
    const { EMBED_KEY_ENV: _drop, ...rest } = base;
    expect(() => loadConfig(rest, root)).toThrow("EMBED_KEY_ENV");
  });

  it("enables hybrid search unless it is switched off explicitly", () => {
    expect(loadConfig(base, root).enableHybrid).toBe(true);
    expect(loadConfig({ ...base, CODE_ENABLE_HYBRID: "true" }, root).enableHybrid).toBe(true);
    expect(loadConfig({ ...base, CODE_ENABLE_HYBRID: "false" }, root).enableHybrid).toBe(false);
  });

  it.each(["", "1", "TRUE", "no"])("rejects CODE_ENABLE_HYBRID=%j", (value) => {
    expect(() => loadConfig({ ...base, CODE_ENABLE_HYBRID: value }, root)).toThrow("CODE_ENABLE_HYBRID");
  });

  it("returns 10 search results unless another count is set", () => {
    expect(loadConfig(base, root).searchLimit).toBe(10);
    expect(loadConfig({ ...base, CODE_SEARCH_LIMIT: "25" }, root).searchLimit).toBe(25);
  });

  it.each(["", "0", "many"])("rejects CODE_SEARCH_LIMIT=%j", (value) => {
    expect(() => loadConfig({ ...base, CODE_SEARCH_LIMIT: value }, root)).toThrow("CODE_SEARCH_LIMIT");
  });

  it("reads auth overrides with protocol defaults", () => {
    const cfg = loadConfig(base, root);
    expect(cfg.embedKeyEnv).toBe("EMBEDLLM_MASTER_KEY");
    expect(cfg.authHeader).toBe("Authorization");
    expect(cfg.authScheme).toBe("Bearer");
    const custom = loadConfig(
      { ...base, EMBED_AUTH_HEADER: "X-API-Key", EMBED_AUTH_SCHEME: "" }, root,
    );
    expect(custom.authHeader).toBe("X-API-Key");
    expect(custom.authScheme).toBe("Bearer");
  });
});
