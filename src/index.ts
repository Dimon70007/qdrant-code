import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config.js";
import { UpstreamBridge, upstreamEntry } from "./upstream-bridge.js";
import { AsyncQueue } from "./queue.js";
import { startWatcher } from "./watcher.js";
import { createServer } from "./mcp-server.js";

const cfg = loadConfig(process.env, process.cwd());
const child = new StdioClientTransport({
  command: cfg.nodeBin,
  args: [upstreamEntry(cfg.repoRoot)],
  env: {
    ...process.env,
    QDRANT_URL: cfg.qdrantUrl,
    EMBEDDING_PROVIDER: "openai",
    EMBEDDING_BASE_URL: cfg.embedUrl,
    OPENAI_BASE_URL: cfg.embedUrl,
    OPENAI_API_KEY: process.env.EMBEDLLM_MASTER_KEY || "",
  },
});
const client = new Client({ name: "qdrant-code-upstream", version: "1.0.0" });
await client.connect(child);
const bridge = new UpstreamBridge(cfg, client as any);
const deadLetter = join(homedir(), ".local", "share", "qdrant-code", "dead-letter.jsonl");
const { appendFileSync } = await import("node:fs");
const queue = new AsyncQueue(
  async () => { await bridge.callTool("reindex_changes", { path: cfg.repoRoot }); },
  { retryMs: cfg.debounceMs, maxAttempts: 3 },
  (line) => appendFileSync(deadLetter, `${new Date().toISOString()} ${line}\n`),
);
startWatcher(cfg, (job) => queue.enqueue(job));
const { server } = createServer(cfg, bridge, queue);
await server.connect(new StdioServerTransport());
