#!/usr/bin/env node
// Stop the live qdrant-code MCP instance recorded in the project pid lock.
// SIGTERM only; no SIGKILL, no pkill, no privileged command.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const repoRoot = process.argv[2];
if (!repoRoot) {
  console.error("stop-instance: ERROR: missing repo root");
  process.exit(2);
}
const lock = join(repoRoot, "logs", "qdrant-code", "instance.lock");
if (!existsSync(lock)) {
  console.log("stop-instance: absent (no live instance recorded)");
  process.exit(0);
}

let info;
try {
  info = JSON.parse(readFileSync(lock, "utf8"));
  if (!Number.isInteger(info.pid) || info.pid <= 0) throw new Error("bad pid");
} catch {
  unlinkSync(lock);
  console.log("stop-instance: stale lock removed (unreadable)");
  process.exit(0);
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function matches(pid) {
  try {
    const procPath = `/proc/${pid}/cmdline`;
    if (existsSync(procPath)) {
      return readFileSync(procPath, "utf8").replace(/\0/g, " ").includes("qdrant-code");
    }
    return execFileSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" })
      .includes("qdrant-code");
  } catch { return false; }
}

if (!alive(info.pid) || !matches(info.pid) || info.pid === process.pid) {
  unlinkSync(lock);
  console.log(`stop-instance: stale lock removed (pid ${info.pid})`);
  process.exit(0);
}

process.kill(info.pid, "SIGTERM");
const deadline = Date.now() + 3000;
while (alive(info.pid)) {
  if (Date.now() >= deadline) {
    console.error(`stop-instance: pid ${info.pid} did not exit after SIGTERM; refusing to force it`);
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
}
unlinkSync(lock);
console.log(`stop-instance: stopped pid ${info.pid} and removed the lock`);
