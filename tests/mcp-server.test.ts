import { describe, expect, it } from "vitest";
import { FORWARDED_TOOLS, indexStatusPayload, statusSync } from "../src/mcp-server.js";
import { AsyncQueue } from "../src/queue.js";

describe("MCP tool contract", () => {
  it("keeps the upstream tool names so rag-project-search needs no change", () => {
    expect(FORWARDED_TOOLS).toEqual([
      "index_codebase", "reindex_changes", "search_code", "semantic_search",
      "get_index_status", "list_collections", "get_collection_info",
      "hybrid_search", "search_git_history", "index_git_history",
    ]);
  });

  it("reports sync pending, last_error, collection and stale", () => {
    const queue = new AsyncQueue(
      async () => {},
      { retryMs: 1, maxAttempts: 2, debounceMs: 100, maxQueueMs: 500 },
      () => {},
    );
    expect(statusSync(queue, "code_abcd1234")).toEqual({
      pending: 0, last_error: null, collection: "code_abcd1234", stale: false,
    });
  });

  it("keeps a plain-text upstream status instead of throwing", () => {
    const sync = { pending: 0, last_error: null, collection: "code_abcd1234", stale: false };
    expect(indexStatusPayload("Codebase already indexed", sync)).toEqual({
      status: "Codebase already indexed", sync,
    });
  });

  it("still merges a JSON upstream status", () => {
    const sync = { pending: 0, last_error: null, collection: "code_abcd1234", stale: false };
    expect(indexStatusPayload('{"points": 7}', sync)).toEqual({ points: 7, sync });
  });
});
