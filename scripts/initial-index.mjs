import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const configPath = process.env.CONFIG;
const pinPath = process.env.PIN;
const envFilePath = process.env.ENV_FILE;
const repoRoot = process.env.REPO_ROOT;
const installDir = process.env.INSTALL_DIR;
if (!configPath || !pinPath || !envFilePath || !repoRoot || !installDir) {
  throw new Error("missing CONFIG/PIN/ENV_FILE/REPO_ROOT/INSTALL_DIR");
}
const cfg = JSON.parse(readFileSync(configPath, "utf8"));
const pin = readFileSync(pinPath, "utf8").trim();
if (!/^[0-9a-f]{40}$/.test(pin)) throw new Error("FORK_SHA invalid (expected 40 hex)");
const envFile = Object.fromEntries(
  readFileSync(envFilePath, "utf8").split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^['"]|['"]$/g, "")];
    }),
);
const token = envFile[cfg.EMBED_KEY_ENV];
if (!token) throw new Error(`missing ${cfg.EMBED_KEY_ENV} in ${envFilePath}`);
const qkey = envFile[cfg.QDRANT_KEY_ENV];
if (!qkey) throw new Error(`missing ${cfg.QDRANT_KEY_ENV} in ${envFilePath}`);
const entry = `${installDir}/build/index.js`;
const child = new StdioClientTransport({
  command: process.env.NODE_BIN,
  args: [entry],
  cwd: repoRoot,
  env: {
    ...process.env,
    NODE_BIN: process.env.NODE_BIN,
    FORK_SHA: pin,
    EMBED_KEY_ENV: cfg.EMBED_KEY_ENV,
    EMBED_AUTH_HEADER: cfg.EMBED_AUTH_HEADER || "Authorization",
    EMBED_AUTH_SCHEME: cfg.EMBED_AUTH_SCHEME || "Bearer",
    QDRANT_URL: cfg.QDRANT_URL,
    EMBEDLLM_BASE_URL: cfg.EMBEDDING_BASE_URL,
    EMBEDDING_BASE_URL: cfg.EMBEDDING_BASE_URL,
    EMBEDDING_MODEL: cfg.EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS: String(cfg.EMBEDDING_DIMENSIONS),
    RAG_DEBOUNCE_MS: String(cfg.RAG_DEBOUNCE_MS),
    RAG_MAX_QUEUE_MS: String(cfg.RAG_MAX_QUEUE_MS),
    EMBEDDING_PROVIDER: "openai",
    OPENAI_BASE_URL: cfg.EMBEDDING_BASE_URL,
    REPO_ROOT: repoRoot,
    [cfg.EMBED_KEY_ENV]: token,
    [cfg.QDRANT_KEY_ENV]: qkey,
  },
});
const client = new Client({ name: "qdrant-code-initial-index", version: "1.0.0" });
await client.connect(child);
const status = await client.callTool({ name: "get_index_status", arguments: { path: repoRoot } });
const startedAt = Date.now();
const formatDuration = (ms) => {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return minutes > 0 ? `${minutes}m${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
};
const fractionPercent = (message) => {
  const match = String(message ?? "").match(/(\d+)\/(\d+)/);
  if (!match) return null;
  const done = Number(match[1]);
  const denom = Number(match[2]);
  if (!Number.isFinite(done) || !Number.isFinite(denom) || denom <= 0) return null;
  return (done / denom) * 100;
};
const renderProgress = (progress) => {
  const fromMessage = fractionPercent(progress.message);
  const raw = Number(progress.progress);
  const total = Number(progress.total);
  const pct = fromMessage !== null
    ? fromMessage
    : Number.isFinite(raw) && Number.isFinite(total) && total > 0
      ? (raw / total) * 100
      : raw;
  const clamped = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0;
  const elapsedMs = Date.now() - startedAt;
  const remaining = clamped > 0
    ? formatDuration(elapsedMs * (100 - clamped) / clamped)
    : "?";
  const width = 20;
  const filled = Math.round((clamped / 100) * width);
  const bar = `${"#".repeat(filled)}${"-".repeat(width - filled)}`;
  const message = progress.message ? ` ${progress.message}` : "";
  process.stdout.write(
    `\r[${bar}] ${clamped.toFixed(0)}% elapsed ${formatDuration(elapsedMs)} remaining ${remaining}${message}`,
  );
};
await client.callTool(
  { name: "index_codebase", arguments: { path: repoRoot } },
  undefined,
  { timeout: 30 * 60 * 1000, resetTimeoutOnProgress: true, onprogress: renderProgress },
);
process.stdout.write("\n");
console.error(`initial-index: get_index_status ok, index_codebase requested (${pin})`);
await client.close();
void status;
