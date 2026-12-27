import { describe, expect, it, vi } from "vitest";
import { UpstreamBridge, upstreamEntry } from "../src/upstream-bridge.js";
import type { Config } from "../src/config.js";

const cfg = {
  repoRoot: "/repo/clone", nodeBin: "/opt/node/bin/node",
  qdrantUrl: "http://127.0.0.1:6333", collection: "code_abcd1234",
  embedUrl: "http://embedllm.invalid:4010/v1", embedModel: "qwen3-embedding:0.6b-fp16",
  embedDimensions: 1024, embedKeyEnv: "EMBEDLLM_MASTER_KEY",
  authHeader: "Authorization", authScheme: "Bearer",
  forkSha: "bcd08b7", debounceMs: 5000, maxQueueMs: 20000,
  cloneId: "abcd1234",
} as Config;

describe("UpstreamBridge", () => {
  it("resolves the pinned upstream entry from the adapter package", () => {
    expect(upstreamEntry(process.cwd())).toMatch(/@mhalder\/qdrant-mcp-server\/build\/index\.js$/);
  });

  it("forwards tool calls through the MCP client", async () => {
    const callTool = vi.fn().mockResolvedValue({ content: [{ text: "ok" }] });
    const bridge = new UpstreamBridge(cfg, { callTool } as any);
    const result = await bridge.callTool("get_index_status", { path: cfg.repoRoot });
    expect(callTool).toHaveBeenCalledWith(
      { name: "get_index_status", arguments: { path: cfg.repoRoot } }, undefined, expect.any(Object),
    );
    expect(result.content[0].text).toBe("ok");
  });

  it("passes onprogress to the upstream client so a progress token is requested", async () => {
    const callTool = vi.fn().mockResolvedValue({ content: [{ text: "ok" }] });
    const bridge = new UpstreamBridge(cfg, { callTool } as any);
    const onprogress = vi.fn();
    await bridge.callTool("index_codebase", { path: cfg.repoRoot }, onprogress);
    expect(callTool).toHaveBeenCalledWith(
      { name: "index_codebase", arguments: { path: cfg.repoRoot } },
      undefined,
      expect.objectContaining({
        timeout: 30 * 60 * 1000,
        resetTimeoutOnProgress: true,
        onprogress,
      }),
    );
  });
});
