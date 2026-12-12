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
  forkSha: string;
  nodeBin: string;
  debounceMs: number;
  maxQueueMs: number;
  cloneId: string;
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

export function loadConfig(env: NodeJS.ProcessEnv, repoRootInput: string): Config {
  const repoRoot = resolve(repoRootInput);
  const origin = execFileSync("git", ["remote", "get-url", "origin"], {
    cwd: repoRoot, encoding: "utf8",
  }).trim();
  if (!origin) throw new Error("empty git origin: refusing machine-specific collection");
  const cloneId = createHash("md5").update(repoRoot).digest("hex").slice(0, 8);
  return {
    repoRoot,
    qdrantUrl: required(env, "QDRANT_URL"),
    collection: collectionName(origin, cloneId),
    embedUrl: required(env, "EMBEDLLM_BASE_URL"),
    embedModel: required(env, "EMBEDDING_MODEL"),
    embedDimensions: integer(env, "EMBEDDING_DIMENSIONS"),
    forkSha: required(env, "FORK_SHA"),
    nodeBin: required(env, "NODE_BIN"),
    debounceMs: integer(env, "RAG_DEBOUNCE_MS"),
    maxQueueMs: integer(env, "RAG_MAX_QUEUE_MS"),
    cloneId,
  };
}
