import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Config } from "./config.js";

export function upstreamEntry(_repoRoot: string): string {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@mhalder/qdrant-mcp-server/package.json");
  return join(dirname(manifest), "build", "index.js");
}

export function upstreamLaunch(cfg: Config, env: NodeJS.ProcessEnv, embedKey: string) {
  return {
    command: cfg.nodeBin,
    args: ["--import", new URL("./upstream-preload.js", import.meta.url).href, upstreamEntry(cfg.repoRoot)],
    env: {
      ...env as Record<string, string>,
      QDRANT_URL: cfg.qdrantUrl,
      EMBEDDING_PROVIDER: "openai",
      EMBEDDING_BASE_URL: cfg.embedUrl,
      OPENAI_BASE_URL: cfg.embedUrl,
      EMBED_KEY_ENV: cfg.embedKeyEnv,
      EMBED_AUTH_HEADER: cfg.authHeader,
      EMBED_AUTH_SCHEME: cfg.authScheme,
      OPENAI_API_KEY: embedKey,
      CODE_ENABLE_HYBRID: String(cfg.enableHybrid),
      CODE_SEARCH_LIMIT: String(cfg.searchLimit),
    },
  };
}

const INDEX_WRITERS = new Set(["index_codebase", "reindex_changes"]);

export type ToolProgress = {
  progress: number;
  total?: number;
  message?: string;
};

export class UpstreamBridge {
  constructor(
    private readonly cfg: Config,
    private readonly client?: { callTool: (...args: any[]) => Promise<any> },
  ) {}

  async callTool(
    name: string,
    args: Record<string, unknown>,
    onprogress?: (progress: ToolProgress) => void,
  ): Promise<any> {
    if (!this.client) throw new Error("UpstreamBridge not started");
    if (INDEX_WRITERS.has(name)) await this.assertCollectionSchema();
    const options: {
      timeout: number;
      resetTimeoutOnProgress: boolean;
      onprogress?: (progress: ToolProgress) => void;
    } = { timeout: 30 * 60 * 1000, resetTimeoutOnProgress: true };
    if (onprogress) options.onprogress = onprogress;
    return this.client.callTool(
      { name, arguments: args },
      undefined,
      options,
    );
  }

  /** Upstream deletes old chunks before a mismatched upsert fails, so a mismatch must stop here. */
  private async assertCollectionSchema(): Promise<void> {
    const { collection, enableHybrid } = this.cfg;
    const collections = await this.readJson("list_collections", {});
    if (!collections.includes(collection)) return;
    const info = await this.readJson("get_collection_info", { name: collection });
    if (info.hybridEnabled === enableHybrid) return;
    throw new Error(
      `collection ${collection} has hybrid=${info.hybridEnabled}, but CODE_ENABLE_HYBRID=${enableHybrid}: `
      + "refusing to write. Rebuild it with make clear-index, then make reindex",
    );
  }

  private async readJson(name: string, args: Record<string, unknown>): Promise<any> {
    const result = await this.client!.callTool({ name, arguments: args });
    const body = result.content?.[0]?.text ?? "";
    if (result.isError) throw new Error(`${name} failed, collection schema unknown: ${body}`);
    return JSON.parse(body);
  }

  async close(): Promise<void> { /* owned by start() in index.ts */ }
}
