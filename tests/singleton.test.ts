import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decideLock, discoverInstancePids, instanceFingerprint, instanceLockPath, isQdrantCodeProcess } from "../src/singleton.js";

const ours = { pid: 222, fingerprint: "new-fp" };
const existing = (over: Record<string, unknown> = {}) => ({
  pid: 111,
  fingerprint: "old-fp",
  entry: "/install/build/index.js",
  startedAt: "2026-12-13T00:00:00.000Z",
  ...over,
});

describe("single-instance decision", () => {
  it("claims when no lock exists", () => {
    expect(decideLock(null, ours, false, false)).toBe("claim");
  });

  it("reclaims a lock whose pid is dead", () => {
    expect(decideLock(existing(), ours, false, false)).toBe("claim");
  });

  it("reclaims a lock whose pid was reused by an unrelated process", () => {
    expect(decideLock(existing(), ours, true, false)).toBe("claim");
  });

  it("refuses a live duplicate with the same config fingerprint", () => {
    expect(decideLock(existing({ fingerprint: "new-fp" }), ours, true, true)).toBe("duplicate");
  });

  it("takes over a live instance running a different config", () => {
    expect(decideLock(existing(), ours, true, true)).toBe("takeover");
  });

  it("claims its own lock on an in-process restart", () => {
    expect(decideLock(existing({ pid: ours.pid }), ours, true, true)).toBe("claim");
  });
});

describe("instance fingerprint", () => {
  it("is stable for identical input", () => {
    expect(instanceFingerprint("code-embeddings", "sha1", "entry"))
      .toBe(instanceFingerprint("code-embeddings", "sha1", "entry"));
  });

  it("changes with the embedding model", () => {
    expect(instanceFingerprint("code-embeddings", "sha1", "entry"))
      .not.toBe(instanceFingerprint("old-model", "sha1", "entry"));
  });

  it("changes with the fork sha", () => {
    expect(instanceFingerprint("code-embeddings", "sha1", "entry"))
      .not.toBe(instanceFingerprint("code-embeddings", "sha2", "entry"));
  });
});

describe("lock location", () => {
  it("stays inside the project log directory", () => {
    expect(instanceLockPath("/repo"))
      .toBe(join("/repo", "logs", "qdrant-code", "instance.lock"));
  });
});

describe("unregistered process discovery", () => {
  it("recognises the adapter and upstream server command lines", () => {
    expect(isQdrantCodeProcess("/node /home/u/.local/share/l2m-rag-mcp/qdrant-code/build/index.js"))
      .toBe(true);
    expect(isQdrantCodeProcess(
      "/node /home/u/.local/share/l2m-rag-mcp/qdrant-code/node_modules/@mhalder/qdrant-mcp-server/build/index.js",
    )).toBe(true);
  });

  it("ignores unrelated node servers", () => {
    expect(isQdrantCodeProcess("/node /home/u/lsp-mcp-server/dist/index.js")).toBe(false);
  });

  it("returns a pid list", async () => {
    expect(Array.isArray(await discoverInstancePids())).toBe(true);
  });
});
