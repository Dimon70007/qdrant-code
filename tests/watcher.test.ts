import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readIgnorePatterns } from "../src/watcher.js";

describe("readIgnorePatterns", () => {
  it("keeps .env, logs, docs and models out of the watched set", () => {
    const root = mkdtempSync(join(tmpdir(), "qdrant-code-"));
    writeFileSync(join(root, ".contextignore"), ".env\nlogs/\ndocs/\nmodels/\n");
    expect(readIgnorePatterns(root)).toEqual(
      expect.arrayContaining([".env", "logs/", "docs/", "models/"]),
    );
  });
});
