import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readIgnorePatterns, trackedFiles } from "../src/watcher.js";

describe("readIgnorePatterns", () => {
  it("keeps .env, logs, docs and models out of the watched set", () => {
    const root = mkdtempSync(join(tmpdir(), "qdrant-code-"));
    writeFileSync(join(root, ".contextignore"), ".env\nlogs/\ndocs/\nmodels/\n");
    expect(readIgnorePatterns(root)).toEqual(
      expect.arrayContaining([".env", "logs/", "docs/", "models/"]),
    );
  });
});

describe("trackedFiles", () => {
  it("returns project files without gitlinks or directory entries", () => {
    const files = trackedFiles(process.cwd());
    expect(files).toContain("src/index.ts");
    expect(files.every((file) => !file.includes(".git/"))).toBe(true);
  });
});
