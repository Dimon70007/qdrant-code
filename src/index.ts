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
import { acquireInstance } from "./singleton.js";

const repoRoot = (process.env.REPO_ROOT || "").trim();
if (!repoRoot) throw new Error("missing REPO_ROOT: refusing silent substitution");
const cfg = loadConfig(process.env, repoRoot);
const embedKey = (process.env[cfg.embedKeyEnv] || "").trim();
if (!embedKey) throw new Error(`missing ${cfg.embedKeyEnv}: refusing silent substitution`);
await acquireInstance({
  repoRoot: cfg.repoRoot,
  embedModel: cfg.embedModel,
  forkSha: cfg.forkSha,
  entry: upstreamEntry(cfg.repoRoot),
});
const child = new StdioClientTransport({
  command: cfg.nodeBin,
  args: [upstreamEntry(cfg.repoRoot)],
  env: {
    ...process.env,
    QDRANT_URL: cfg.qdrantUrl,
    EMBEDDING_PROVIDER: "openai",
    EMBEDDING_BASE_URL: cfg.embedUrl,
    OPENAI_BASE_URL: cfg.embedUrl,
    EMBED_KEY_ENV: cfg.embedKeyEnv,
    EMBED_AUTH_HEADER: cfg.authHeader,
    EMBED_AUTH_SCHEME: cfg.authScheme,
    OPENAI_API_KEY: embedKey,
  },
});
const client = new Client({ name: "qdrant-code-upstream", version: "1.0.0" });
await client.connect(child);
const bridge = new UpstreamBridge(cfg, client as any);
const deadLetter = join(homedir(), ".local", "share", "qdrant-code", "dead-letter.jsonl");
const { appendFileSync } = await import("node:fs");
const queue = new AsyncQueue(
  async () => { await bridge.callTool("reindex_changes", { path: cfg.repoRoot }); },
  { retryMs: cfg.debounceMs, maxAttempts: 3, debounceMs: cfg.debounceMs, maxQueueMs: cfg.maxQueueMs },
  (line) => appendFileSync(deadLetter, `${new Date().toISOString()} ${line}\n`),
);
startWatcher(cfg, (job) => queue.enqueue(job));
const { server } = createServer(cfg, bridge, queue);
await server.connect(new StdioServerTransport());
