import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, FORWARDED_TOOLS, indexStatusPayload, statusSync } from "../src/mcp-server.js";
import type { Config } from "../src/config.js";
import { AsyncQueue } from "../src/queue.js";
import type { UpstreamBridge } from "../src/upstream-bridge.js";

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

const cfg = {
  repoRoot: "/repo/clone", nodeBin: "/opt/node/bin/node",
  qdrantUrl: "http://127.0.0.1:6333", collection: "code_abcd1234",
  embedUrl: "http://embedllm.invalid:4010/v1", embedModel: "qwen3-embedding:0.6b-fp16",
  embedDimensions: 1024, embedKeyEnv: "EMBEDLLM_MASTER_KEY",
  authHeader: "Authorization", authScheme: "Bearer",
  forkSha: "bcd08b7", debounceMs: 5000, maxQueueMs: 20000,
  cloneId: "abcd1234",
} as Config;

describe("adapter progress forwarding", () => {
  it("forwards index_codebase progress, total and message to the outer client", async () => {
    const seen: Array<{ progress: number; total?: number; message?: string }> = [];
    const bridge = {
      async callTool(
        _name: string,
        _args: Record<string, unknown>,
        onprogress?: (progress: { progress: number; total?: number; message?: string }) => void,
      ) {
        onprogress?.({ progress: 12, total: 100, message: "[chunk] file 1/10" });
        return { content: [{ type: "text", text: "ok" }] };
      },
    };
    const queue = new AsyncQueue(
      async () => {},
      { retryMs: 1, maxAttempts: 1, debounceMs: 60_000, maxQueueMs: 120_000 },
      () => {},
    );
    const { server } = createServer(cfg, bridge as unknown as UpstreamBridge, queue);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "progress-test", version: "1.0.0" });
    await client.connect(clientTransport);
    await client.callTool(
      { name: "index_codebase", arguments: { path: cfg.repoRoot } },
      undefined,
      { onprogress: (progress) => { seen.push(progress); } },
    );
    expect(seen).toEqual([{ progress: 12, total: 100, message: "[chunk] file 1/10" }]);
    await client.close();
    await server.close();
  });
});
