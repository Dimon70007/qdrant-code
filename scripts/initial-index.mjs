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
    [cfg.EMBED_KEY_ENV]: token,
    [cfg.QDRANT_KEY_ENV]: qkey,
  },
});
const client = new Client({ name: "qdrant-code-initial-index", version: "1.0.0" });
await client.connect(child);
const status = await client.callTool({ name: "get_index_status", arguments: { path: repoRoot } });
await client.callTool(
  { name: "index_codebase", arguments: { path: repoRoot } },
  undefined,
  { timeout: 30 * 60 * 1000, resetTimeoutOnProgress: true },
);
console.log(`initial-index: get_index_status ok, index_codebase requested (${pin})`);
await client.close();
void status;
