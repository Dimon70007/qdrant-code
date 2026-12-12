import { describe, expect, it } from "vitest";
import { loadConfig, collectionName } from "../src/config.js";

const root = process.cwd();

const base = {
  QDRANT_URL: "http://127.0.0.1:6333",
  EMBEDLLM_BASE_URL: "http://192.168.1.230:4010/v1",
  EMBEDDING_MODEL: "qwen3-embedding:0.6b-fp16",
  EMBEDDING_DIMENSIONS: "1024",
  FORK_SHA: "bcd08b7f8a2b3344104ef26aefb1ca14457a8bf4",
  NODE_BIN: "/opt/node/bin/node",
  RAG_DEBOUNCE_MS: "400",
  RAG_MAX_QUEUE_MS: "2500",
};

describe("loadConfig", () => {
  it("reads explicit required fields", () => {
    const cfg = loadConfig(base, root);
    expect(cfg.embedDimensions).toBe(1024);
    expect(cfg.debounceMs).toBe(400);
    expect(cfg.collection).toMatch(/^code_[0-9a-f]{8}$/);
  });

  it("fails closed when the model is missing", () => {
    const { EMBEDDING_MODEL: _drop, ...rest } = base;
    expect(() => loadConfig(rest, root)).toThrow("EMBEDDING_MODEL");
  });

  it("does not derive a collection from the absolute path alone", () => {
    expect(collectionName("ssh://git@host/o/r.git", "abcd1234"))
      .toBe(collectionName("ssh://git@host/o/r.git", "abcd1234"));
    expect(collectionName("ssh://git@host/o/r.git", "abcd1234"))
      .not.toBe(collectionName("ssh://git@host/o/r.git", "wxyz5678"));
  });
});
