import { readFileSync } from "node:fs";

const driverPath = process.argv[2];
const elapsedMs = Number(process.argv[3]);
const progressJson = process.argv[4];
if (!driverPath || !Number.isFinite(elapsedMs) || !progressJson) {
  throw new Error("usage: render_qdrant_code_progress.mjs <initial-index.mjs> <elapsedMs> <progressJson>");
}

const src = readFileSync(driverPath, "utf8");
const blockStart = src.indexOf("const formatDuration");
const blockEnd = src.indexOf('await client.callTool(\n  { name: "index_codebase"');
if (blockStart < 0 || blockEnd < 0 || blockEnd <= blockStart) {
  throw new Error("initial-index.mjs is missing formatDuration/renderProgress");
}

const now = 1_700_000_000_000;
const frozenDate = { now: () => now };
let captured = "";
const fakeProcess = {
  stdout: {
    write(chunk) {
      captured += String(chunk);
    },
  },
};
const startedAt = now - elapsedMs;
const progress = JSON.parse(progressJson);
const render = new Function(
  "Date",
  "process",
  "startedAt",
  "progress",
  `${src.slice(blockStart, blockEnd)}\nrenderProgress(progress);\n`,
);
render(frozenDate, fakeProcess, startedAt, progress);
process.stdout.write(captured);
