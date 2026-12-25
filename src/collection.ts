import { createHash } from "node:crypto";

/** Match `@mhalder/qdrant-mcp-server` `normalizeRemoteUrl`. */
export function normalizeRemoteUrl(url: string): string {
  if (!url) return "";
  return url
    .replace(/^git@[^:]+:/, "")
    .replace(/^https?:\/\/[^/]+\//, "")
    .replace(/\.git$/, "");
}

export function collectionName(origin: string): string {
  const normalized = normalizeRemoteUrl(origin.trim());
  if (!normalized) {
    throw new Error("empty normalized origin: refusing collection name");
  }
  return `code_${createHash("md5").update(normalized).digest("hex").slice(0, 8)}`;
}
