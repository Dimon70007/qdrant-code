import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Config } from "./config.js";

export function upstreamEntry(repoRoot: string): string {
  const require = createRequire(join(repoRoot, "package.json"));
  const manifest = require.resolve("@mhalder/qdrant-mcp-server/package.json");
  return join(dirname(manifest), "build", "index.js");
}

export class UpstreamBridge {
  constructor(
    private readonly cfg: Config,
    private readonly client?: { callTool: (...args: any[]) => Promise<any> },
  ) {}

  async callTool(name: string, args: Record<string, unknown>): Promise<any> {
    if (!this.client) throw new Error("UpstreamBridge not started");
    return this.client.callTool(
      { name, arguments: args },
      undefined,
      { timeout: 30 * 60 * 1000, resetTimeoutOnProgress: true },
    );
  }

  async close(): Promise<void> { /* owned by start() in index.ts */ }
}
