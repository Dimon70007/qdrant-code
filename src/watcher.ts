import { execFileSync } from "node:child_process";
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

function indexedPaths(cwd: string): { files: string[]; links: string[] } {
  const out = execFileSync("git", ["ls-files", "-s", "-z"], { cwd, encoding: "utf8" });
  const files: string[] = [];
  const links: string[] = [];
  for (const entry of out.split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab < 0) continue;
    const mode = entry.slice(0, tab).trim().split(/\s+/)[0];
    const path = entry.slice(tab + 1);
    if (mode === "160000") links.push(path);
    else files.push(path);
  }
  return { files, links };
}

export function trackedFiles(root: string): string[] {
  const { files, links } = indexedPaths(root);
  for (const link of links) {
    try {
      const nested = indexedPaths(join(root, link));
      for (const path of nested.files) files.push(`${link}/${path}`);
    } catch { /* uninitialised or unreadable submodule: no watch targets */ }
  }
  return files;
}

export function startWatcher(cfg: Config, enqueue: (job: Job) => void): () => void {
  const files = trackedFiles(cfg.repoRoot).map((path) => join(cfg.repoRoot, path));
  if (files.length === 0) return () => {};
  const watcher = chokidar.watch(files, {
    ignored: readIgnorePatterns(cfg.repoRoot),
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: cfg.debounceMs, pollInterval: 100 },
  });
  watcher.on("error", (error) => {
    console.error(`watcher: ${(error as NodeJS.ErrnoException).code ?? "error"} (path skipped)`);
  });
  const send = (path: string, kind: Job["kind"]) => enqueue({ path: relative(cfg.repoRoot, path), kind });
  watcher.on("add", (p) => send(p, "upsert"));
  watcher.on("change", (p) => send(p, "upsert"));
  watcher.on("unlink", (p) => send(p, "delete"));
  watcher.on("unlinkDir", (p) => send(p, "delete"));
  return () => { void watcher.close(); };
}
