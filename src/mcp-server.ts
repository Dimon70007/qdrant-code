import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Config } from "./config.js";
import type { ToolProgress, UpstreamBridge } from "./upstream-bridge.js";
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

export function indexStatusPayload(text: string, sync: ReturnType<typeof statusSync>) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { status: text };
  }
  const base = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : { status: text };
  return { ...base, sync };
}

export function createServer(cfg: Config, bridge: UpstreamBridge, queue: AsyncQueue) {
  const server = new Server(
    { name: "qdrant-code", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: FORWARDED_TOOLS.map((name) => ({ name, inputSchema: { type: "object" } })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request: any, extra: any) => {
    const { name, arguments: args } = request.params;
    if (!(FORWARDED_TOOLS as readonly string[]).includes(name)) throw new Error(`unknown tool: ${name}`);
    const progressToken = extra?._meta?.progressToken;
    const onprogress = progressToken === undefined
      ? undefined
      : (progress: ToolProgress) => {
          void extra.sendNotification({
            method: "notifications/progress",
            params: {
              progressToken,
              progress: progress.progress,
              total: progress.total,
              message: progress.message,
            },
          });
        };
    const result = await bridge.callTool(name, { ...args, path: cfg.repoRoot }, onprogress);
    if (name === "get_index_status") {
      const text = (result.content || []).map((c: any) => c.text || "").join("\n");
      const payload = indexStatusPayload(text, statusSync(queue, cfg.collection));
      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      };
    }
    if (name === "index_codebase" || name === "reindex_changes") {
      queue.enqueue({ path: String(args?.path || cfg.repoRoot), kind: "upsert" });
    }
    return result;
  });
  return { server, FORWARDED_TOOLS };
}
