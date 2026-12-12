import { describe, expect, it, vi } from "vitest";
import { AsyncQueue } from "../src/queue.js";

describe("AsyncQueue", () => {
  it("serializes jobs and retries a failure once", async () => {
    const run = vi.fn()
      .mockRejectedValueOnce(new Error("embedllm down"))
      .mockResolvedValue(undefined);
    const log = vi.fn();
    const q = new AsyncQueue(run, { retryMs: 1, maxAttempts: 2 }, log);
    q.enqueue({ path: "src/a.ts", kind: "upsert" });
    await q.drain();
    expect(run).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("src/a.ts"));
    expect(q.pending).toBe(0);
  });

  it("dead-letters a job after the attempt cap", async () => {
    const run = vi.fn().mockRejectedValue(new Error("still down"));
    const log = vi.fn();
    const q = new AsyncQueue(run, { retryMs: 1, maxAttempts: 2 }, log);
    q.enqueue({ path: "src/b.ts", kind: "delete" });
    await q.drain();
    expect(q.lastError).toContain("still down");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("DEAD src/b.ts"));
  });
});
