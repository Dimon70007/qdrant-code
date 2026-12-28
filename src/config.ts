import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { collectionName } from "./collection.js";

export { collectionName } from "./collection.js";

export type Config = {
  repoRoot: string;
  qdrantUrl: string;
  collection: string;
  embedUrl: string;
  embedModel: string;
  embedDimensions: number;
  embedKeyEnv: string;
  authHeader: string;
  authScheme: string;
  forkSha: string;
  nodeBin: string;
  debounceMs: number;
  maxQueueMs: number;
  cloneId: string;
  enableHybrid: boolean;
  searchLimit: number;
};

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = (env[key] || "").trim();
  if (!value || /^(change-me|REPLACE_)/i.test(value)) {
    throw new Error(`missing/placeholder ${key}: refusing silent substitution`);
  }
  return value;
}

function integer(env: NodeJS.ProcessEnv, key: string): number {
  const value = Number(required(env, key));
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${key} must be a positive integer`);
  return value;
}

function hybridEnabled(env: NodeJS.ProcessEnv): boolean {
  const value = env.CODE_ENABLE_HYBRID;
  if (value === undefined || value === "true") return true;
  if (value === "false") return false;
  throw new Error(`CODE_ENABLE_HYBRID must be true or false, got ${JSON.stringify(value)}`);
}

export function loadConfig(env: NodeJS.ProcessEnv, repoRootInput: string): Config {
  const repoRoot = resolve(repoRootInput);
  const origin = execFileSync("git", ["remote", "get-url", "origin"], {
    cwd: repoRoot, encoding: "utf8",
  }).trim();
  if (!origin) throw new Error("empty git origin: refusing machine-specific collection");
  const cloneId = createHash("md5").update(repoRoot).digest("hex").slice(0, 8);
  const debounceMs = integer(env, "RAG_DEBOUNCE_MS");
  const maxQueueMs = integer(env, "RAG_MAX_QUEUE_MS");
  if (maxQueueMs <= debounceMs) {
    throw new Error("RAG_MAX_QUEUE_MS must be greater than RAG_DEBOUNCE_MS");
  }
  return {
    repoRoot,
    qdrantUrl: required(env, "QDRANT_URL"),
    collection: collectionName(origin),
    embedUrl: required(env, "EMBEDLLM_BASE_URL"),
    embedModel: required(env, "EMBEDDING_MODEL"),
    embedDimensions: integer(env, "EMBEDDING_DIMENSIONS"),
    embedKeyEnv: required(env, "EMBED_KEY_ENV"),
    authHeader: (env.EMBED_AUTH_HEADER || "").trim() || "Authorization",
    authScheme: (env.EMBED_AUTH_SCHEME || "").trim() || "Bearer",
    forkSha: required(env, "FORK_SHA"),
    nodeBin: required(env, "NODE_BIN"),
    debounceMs,
    maxQueueMs,
    cloneId,
    enableHybrid: hybridEnabled(env),
    searchLimit: env.CODE_SEARCH_LIMIT === undefined ? 10 : integer(env, "CODE_SEARCH_LIMIT"),
  };
}
