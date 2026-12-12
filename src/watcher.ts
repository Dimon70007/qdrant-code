import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import chokidar from "chokidar";
import type { Config } from "./config.js";
import type { Job } from "./queue.js";

export function readIgnorePatterns(root: string): string[] {
  const path = join(root, ".contextignore");
  let body = "";
  try { body = readFileSync(path, "utf8"); } catch { /* no ignore file */ }
  const patterns = body.split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  return [".git/**", ...patterns];
}

export function startWatcher(cfg: Config, enqueue: (job: Job) => void): () => void {
  const watcher = chokidar.watch(cfg.repoRoot, {
    ignored: readIgnorePatterns(cfg.repoRoot),
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: cfg.debounceMs, pollInterval: 100 },
  });
  const send = (path: string, kind: Job["kind"]) => enqueue({ path: relative(cfg.repoRoot, path), kind });
  watcher.on("add", (p) => send(p, "upsert"));
  watcher.on("change", (p) => send(p, "upsert"));
  watcher.on("unlink", (p) => send(p, "delete"));
  watcher.on("unlinkDir", (p) => send(p, "delete"));
  return () => { void watcher.close(); };
}
