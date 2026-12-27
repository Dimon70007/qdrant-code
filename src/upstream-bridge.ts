import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Config } from "./config.js";

export function upstreamEntry(_repoRoot: string): string {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@mhalder/qdrant-mcp-server/package.json");
  return join(dirname(manifest), "build", "index.js");
}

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

  async close(): Promise<void> { /* owned by start() in index.ts */ }
}
