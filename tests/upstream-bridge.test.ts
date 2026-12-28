import { describe, expect, it, vi } from "vitest";
import { UpstreamBridge, upstreamEntry, upstreamLaunch } from "../src/upstream-bridge.js";
import type { Config } from "../src/config.js";

const cfg = {
  repoRoot: "/repo/clone", nodeBin: "/opt/node/bin/node",
  qdrantUrl: "http://127.0.0.1:6333", collection: "code_abcd1234",
  embedUrl: "http://embedllm.invalid:4010/v1", embedModel: "qwen3-embedding:0.6b-fp16",
  embedDimensions: 1024, embedKeyEnv: "EMBEDLLM_MASTER_KEY",
  authHeader: "Authorization", authScheme: "Bearer",
  forkSha: "bcd08b7", debounceMs: 5000, maxQueueMs: 20000,
  cloneId: "abcd1234", enableHybrid: true, searchLimit: 10,
} as Config;

const text = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

/** Upstream client double: answers the two schema lookups, "ok" to everything else. */
function upstream(collections: unknown, info: unknown = {}) {
  return vi.fn(async ({ name }: { name: string }): Promise<any> => {
    if (name === "list_collections") return collections;
    if (name === "get_collection_info") return info;
    return { content: [{ type: "text", text: "ok" }] };
  });
}

const called = (callTool: ReturnType<typeof upstream>) => callTool.mock.calls.map(([request]) => request.name);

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
    const callTool = upstream(text([]));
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

describe("upstreamLaunch", () => {
  it("loads the preload before the upstream entry", () => {
    const { command, args } = upstreamLaunch(cfg, {}, "EXAMPLE");
    expect(command).toBe(cfg.nodeBin);
    expect(args).toEqual([
      "--import", expect.stringMatching(/^file:.*\/upstream-preload\.js$/), upstreamEntry(cfg.repoRoot),
    ]);
  });

  it.each([true, false])("passes hybrid=%s to upstream explicitly", (enableHybrid) => {
    const { env } = upstreamLaunch({ ...cfg, enableHybrid }, {}, "EXAMPLE");
    expect(env.CODE_ENABLE_HYBRID).toBe(String(enableHybrid));
  });

  it("passes the search result count to upstream", () => {
    expect(upstreamLaunch(cfg, {}, "EXAMPLE").env.CODE_SEARCH_LIMIT).toBe("10");
  });
});

describe("collection schema guard", () => {
  const writers = ["index_codebase", "reindex_changes"];

  it.each(writers)("refuses %s when the collection is dense and hybrid is on", async (name) => {
    const callTool = upstream(text([cfg.collection]), text({ hybridEnabled: false }));
    const bridge = new UpstreamBridge(cfg, { callTool });
    await expect(bridge.callTool(name, {})).rejects.toThrow(/code_abcd1234.*clear-index.*reindex/s);
    expect(called(callTool)).not.toContain(name);
  });

  it("refuses a hybrid collection when hybrid is off", async () => {
    const callTool = upstream(text([cfg.collection]), text({ hybridEnabled: true }));
    const bridge = new UpstreamBridge({ ...cfg, enableHybrid: false }, { callTool });
    await expect(bridge.callTool("reindex_changes", {})).rejects.toThrow("clear-index");
    expect(called(callTool)).not.toContain("reindex_changes");
  });

  it.each(writers)("lets %s through when the schema matches", async (name) => {
    const callTool = upstream(text([cfg.collection]), text({ hybridEnabled: true }));
    await new UpstreamBridge(cfg, { callTool }).callTool(name, {});
    expect(called(callTool)).toContain(name);
  });

  it("lets the first index through when the collection does not exist", async () => {
    const callTool = upstream(text(["code_other"]));
    await new UpstreamBridge(cfg, { callTool }).callTool("index_codebase", {});
    expect(called(callTool)).toEqual(["list_collections", "index_codebase"]);
  });

  it("refuses to write when the schema cannot be read", async () => {
    const callTool = upstream({ isError: true, content: [{ type: "text", text: "fetch failed" }] });
    const bridge = new UpstreamBridge(cfg, { callTool });
    await expect(bridge.callTool("reindex_changes", {})).rejects.toThrow("fetch failed");
    expect(called(callTool)).toEqual(["list_collections"]);
  });

  it("does not check the schema for searches", async () => {
    const callTool = upstream(text([cfg.collection]), text({ hybridEnabled: false }));
    await new UpstreamBridge(cfg, { callTool }).callTool("search_code", {});
    expect(called(callTool)).toEqual(["search_code"]);
  });
});
