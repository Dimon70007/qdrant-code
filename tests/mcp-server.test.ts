import { describe, expect, it } from "vitest";
import { FORWARDED_TOOLS } from "../src/mcp-server.js";

describe("MCP tool contract", () => {
  it("keeps the upstream tool names so rag-project-search needs no change", () => {
    expect(FORWARDED_TOOLS).toEqual([
      "index_codebase", "reindex_changes", "search_code", "semantic_search",
      "get_index_status", "list_collections", "get_collection_info",
      "hybrid_search", "search_git_history", "index_git_history",
    ]);
  });
});
