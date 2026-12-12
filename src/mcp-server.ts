import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Config } from "./config.js";
import type { UpstreamBridge } from "./upstream-bridge.js";
import type { AsyncQueue } from "./queue.js";

export const FORWARDED_TOOLS = [
  "index_codebase", "reindex_changes", "search_code", "semantic_search",
  "get_index_status", "list_collections", "get_collection_info",
  "hybrid_search", "search_git_history", "index_git_history",
] as const;

export function statusSync(queue: AsyncQueue, collection: string) {
  return {
    pending: queue.pending,
    last_error: queue.lastError,
    collection,
    stale: queue.stale,
  };
}

export function createServer(cfg: Config, bridge: UpstreamBridge, queue: AsyncQueue) {
  const server = new Server(
    { name: "qdrant-code", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: FORWARDED_TOOLS.map((name) => ({ name, inputSchema: { type: "object" } })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request: any) => {
    const { name, arguments: args } = request.params;
    if (!(FORWARDED_TOOLS as readonly string[]).includes(name)) throw new Error(`unknown tool: ${name}`);
    const result = await bridge.callTool(name, { ...args, path: cfg.repoRoot });
    if (name === "get_index_status") {
      const text = (result.content || []).map((c: any) => c.text || "").join("\n");
      const parsed = JSON.parse(text);
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            ...parsed,
            sync: statusSync(queue, cfg.collection),
          }, null, 2),
        }],
      };
    }
    if (name === "index_codebase" || name === "reindex_changes") {
      queue.enqueue({ path: String(args?.path || cfg.repoRoot), kind: "upsert" });
    }
    return result;
  });
  return { server, FORWARDED_TOOLS };
}
