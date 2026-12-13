import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type InstanceInfo = {
  pid: number;
  fingerprint: string;
  entry: string;
  startedAt: string;
};

export type LockDecision = "claim" | "duplicate" | "takeover";

export function instanceLockPath(repoRoot: string): string {
  return join(repoRoot, "logs", "qdrant-code", "instance.lock");
}

export function instanceFingerprint(embedModel: string, forkSha: string, entry: string): string {
  return createHash("sha256")
    .update(JSON.stringify({ embedModel, forkSha, entry }))
    .digest("hex")
    .slice(0, 16);
}

export function decideLock(
  existing: InstanceInfo | null,
  ours: { pid: number; fingerprint: string },
  live: boolean,
  matches: boolean,
): LockDecision {
  if (!existing || existing.pid === ours.pid) return "claim";
  if (!live || !matches) return "claim";
  return existing.fingerprint === ours.fingerprint ? "duplicate" : "takeover";
}

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function instanceProcessMatches(info: InstanceInfo): boolean {
  const needle = "qdrant-code";
  try {
    const procPath = `/proc/${info.pid}/cmdline`;
    if (existsSync(procPath)) {
      return readFileSync(procPath, "utf8").replace(/\0/g, " ").includes(needle);
    }
    return execFileSync("ps", ["-p", String(info.pid), "-o", "command="], { encoding: "utf8" })
      .includes(needle);
  } catch { return false; }
}

export function isQdrantCodeProcess(cmdline: string): boolean {
  const text = cmdline.replace(/\0/g, " ");
  return text.includes("/qdrant-code/") && (
    text.includes("build/index.js") || text.includes("@mhalder/qdrant-mcp-server")
  );
}

export async function discoverInstancePids(): Promise<number[]> {
  const found: number[] = [];
  if (existsSync("/proc")) {
    for (const name of readdirSync("/proc")) {
      if (!/^\d+$/.test(name)) continue;
      const pid = Number(name);
      if (pid === process.pid) continue;
      try {
        const cmd = readFileSync(`/proc/${name}/cmdline`, "utf8");
        if (isQdrantCodeProcess(cmd)) found.push(pid);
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

function readLock(path: string): InstanceInfo | null {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (!Number.isInteger(parsed.pid) || typeof parsed.fingerprint !== "string") return null;
    return parsed as InstanceInfo;
  } catch { return null; }
}

async function waitForExit(pid: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (pidAlive(pid)) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}

export async function acquireInstance(params: {
  repoRoot: string;
  embedModel: string;
  forkSha: string;
  entry: string;
}): Promise<() => void> {
  const path = instanceLockPath(params.repoRoot);
  mkdirSync(dirname(path), { recursive: true });
  const ours: InstanceInfo = {
    pid: process.pid,
    fingerprint: instanceFingerprint(params.embedModel, params.forkSha, params.entry),
    entry: params.entry,
    startedAt: new Date().toISOString(),
  };
  const existing = readLock(path);
  const live = existing ? pidAlive(existing.pid) : false;
  const matches = existing && live ? instanceProcessMatches(existing) : false;
  const decision = decideLock(existing, ours, live, matches);
  if (decision === "duplicate") {
    throw new Error(
      `qdrant-code instance already running (pid ${existing!.pid}) with the same configuration; refusing duplicate`,
    );
  }
  const targets = new Set(await discoverInstancePids());
  if (existing && pidAlive(existing.pid) && matches) targets.add(existing.pid);
  targets.delete(process.pid);
  for (const pid of targets) {
    if (!pidAlive(pid)) continue;
    try { process.kill(pid, "SIGTERM"); } catch { /* raced with exit */ }
    if (!(await waitForExit(pid, 3000))) {
      throw new Error(
        `qdrant-code stale instance pid ${pid} did not exit after SIGTERM; refusing to start`,
      );
    }
  }
  if (existing) {
    try { unlinkSync(path); } catch { /* already removed by the exiting instance */ }
  }
  writeFileSync(path, `${JSON.stringify(ours, null, 2)}\n`);
  const release = (): void => {
    try {
      const current = readLock(path);
      if (current && current.pid === process.pid) unlinkSync(path);
    } catch { /* best effort on exit */ }
  };
  process.once("exit", release);
  process.once("SIGINT", () => { release(); process.exit(130); });
  process.once("SIGTERM", () => { release(); process.exit(143); });
  return release;
}
