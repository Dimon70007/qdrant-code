#!/usr/bin/env node
// Stop live qdrant-code MCP instances, whether or not they hold the pid lock.
// Termination is limited to SIGTERM with a bounded wait; never force-kill.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const repoRoot = process.argv[2];
if (!repoRoot) {
  console.error("stop-instance: ERROR: missing repo root");
  process.exit(2);
}
const lock = join(repoRoot, "logs", "qdrant-code", "instance.lock");

function isQdrantCodeProcess(cmdline) {
  const text = cmdline.replace(/\0/g, " ");
  return text.includes("/qdrant-code/") && (
    text.includes("build/index.js") || text.includes("@mhalder/qdrant-mcp-server")
  );
}

function discoverInstancePids() {
  const found = [];
  if (existsSync("/proc")) {
    for (const name of readdirSync("/proc")) {
      if (!/^\d+$/.test(name)) continue;
      const pid = Number(name);
      if (pid === process.pid) continue;
      try {
        if (isQdrantCodeProcess(readFileSync(`/proc/${name}/cmdline`, "utf8"))) found.push(pid);
      } catch { /* process exited between listing and read */ }
    }
    return found;
  }
  try {
    const body = execFileSync("ps", ["-eo", "pid=,command="], { encoding: "utf8" });
    for (const line of body.split("\n")) {
      const match = line.trim().match(/^(\d+)\s+(.*)$/);
      if (!match) continue;
      const pid = Number(match[1]);
      if (pid !== process.pid && isQdrantCodeProcess(match[2])) found.push(pid);
    }
  } catch { /* no process listing available */ }
  return found;
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function matches(pid) {
  try {
    const procPath = `/proc/${pid}/cmdline`;
    if (existsSync(procPath)) {
      return isQdrantCodeProcess(readFileSync(procPath, "utf8"));
    }
    return isQdrantCodeProcess(
      execFileSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }),
    );
  } catch { return false; }
}
async function waitForExit(pid) {
  const deadline = Date.now() + 3000;
  while (alive(pid)) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}

const targets = new Set(discoverInstancePids());
const hadLock = existsSync(lock);
let unreadableLock = false;
if (hadLock) {
  try {
    const info = JSON.parse(readFileSync(lock, "utf8"));
    if (Number.isInteger(info.pid) && info.pid > 0 && alive(info.pid) && matches(info.pid)) {
      targets.add(info.pid);
    }
  } catch { unreadableLock = true; }
}
targets.delete(process.pid);

let failed = false;
for (const pid of targets) {
  if (!alive(pid)) continue;
  try { process.kill(pid, "SIGTERM"); } catch { /* raced with exit */ }
  if (!(await waitForExit(pid))) {
    console.error(`stop-instance: pid ${pid} did not exit after SIGTERM; refusing to force it`);
    failed = true;
  } else {
    console.log(`stop-instance: stopped pid ${pid}`);
  }
}
if (existsSync(lock)) {
  unlinkSync(lock);
  console.log("stop-instance: stale lock removed");
}
if (unreadableLock) console.log("stop-instance: unreadable lock removed");
if (targets.size === 0 && !hadLock) {
  console.log("stop-instance: absent (no live instance and no lock)");
}
process.exit(failed ? 1 : 0);
