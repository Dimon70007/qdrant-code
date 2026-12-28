import { describe, expect, it } from "vitest";
import { tokenize } from "../src/tokenizer.js";

describe("tokenize", () => {
  it("yields one term per Russian word", () => {
    expect(tokenize("выбор движка для новой модели")).toHaveLength(5);
  });

  it("joins Russian word forms", () => {
    expect(tokenize("миграция Миграции МИГРАЦИЮ")).toEqual(["миграц", "миграц", "миграц"]);
  });

  it("keeps identifiers and numbers intact", () => {
    expect(tokenize("qwen4-35b TASK-152 snake_case running"))
      .toEqual(["qwen4", "35b", "task", "152", "snake_case", "running"]);
  });

  it("does not stem tokens that are not purely Russian letters", () => {
    expect(tokenize("миграцию2 міграцію миграцию_x")).toEqual(["миграцию2", "міграцію", "миграцию_x"]);
  });

  it("treats ё as е", () => {
    expect(tokenize("ёлка Ёлка")).toEqual(tokenize("елка елка"));
  });

  it("normalizes decomposed letters", () => {
    expect(tokenize("новый".normalize("NFD"))).toEqual(tokenize("новый"));
  });

  it("returns no terms for punctuation only", () => {
    expect(tokenize("?! -- ...")).toEqual([]);
  });
});
