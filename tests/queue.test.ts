import { afterEach, describe, expect, it, vi } from "vitest";
import { AsyncQueue } from "../src/queue.js";

afterEach(() => vi.useRealTimers());

const opts = { retryMs: 1, maxAttempts: 2, debounceMs: 100, maxQueueMs: 500 };

describe("AsyncQueue coalescing", () => {
  it("coalesces N enqueues in the window into one full-tree run", async () => {
    vi.useFakeTimers();
    const run = vi.fn().mockResolvedValue(undefined);
    const q = new AsyncQueue(run, opts, vi.fn());
    for (let i = 0; i < 5; i += 1) q.enqueue({ path: `src/${i}.ts`, kind: i ? "upsert" : "delete" });
    expect(q.pending).toBe(5);
    await vi.advanceTimersByTimeAsync(100);
    expect(run).toHaveBeenCalledTimes(1);
    expect(q.pending).toBe(0);
  });

  it("forces a pass at maxQueueMs under continuous activity", async () => {
    vi.useFakeTimers();
    const run = vi.fn().mockResolvedValue(undefined);
    const q = new AsyncQueue(run, opts, vi.fn());
    q.enqueue({ path: "a.ts", kind: "upsert" });
    for (let i = 1; i < 6; i += 1) {
      await vi.advanceTimersByTimeAsync(90);
      q.enqueue({ path: `b${i}.ts`, kind: "upsert" });
    }
    await vi.advanceTimersByTimeAsync(60); // cap is measured from the first pending event (t=500)
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("retries a failed batch and dead-letters after the cap", async () => {
    const run = vi.fn()
      .mockRejectedValueOnce(new Error("embedllm down"))
      .mockResolvedValue(undefined);
    const log = vi.fn();
    const q = new AsyncQueue(run, opts, log);
    q.enqueue({ path: "src/a.ts", kind: "upsert" });
    await q.drain();
    expect(run).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("RETRY batch"));
    expect(q.lastError).toBeNull();
    expect(q.stale).toBe(false);
  });

  it("marks stale when the batch dies", async () => {
    const run = vi.fn().mockRejectedValue(new Error("still down"));
    const log = vi.fn();
    const q = new AsyncQueue(run, opts, log);
    q.enqueue({ path: "src/b.ts", kind: "delete" });
    await q.drain();
    expect(q.lastError).toContain("still down");
    expect(q.stale).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("DEAD batch"));
  });
});
