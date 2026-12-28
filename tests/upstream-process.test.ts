// Runs the REAL upstream server; Qdrant and the embedding API are local stubs on random ports.
// The adapter entry itself is never started: its instance guard stops live adapters machine-wide.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Config } from "../src/config.js";
import { upstreamEntry } from "../src/upstream-bridge.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const build = (name: string) => pathToFileURL(join(root, "build", name)).href;
const COLLECTION = "code_abcd1234";
const DIM = 4;
const QUERY = "быстрая лиса прыгает через забор";

let qdrant: Server;
let embed: Server;
let scratch: string;
let hybridCollection = true;
let sparseTerms: number | null = null;
let writes: string[] = [];
let upserts: any[] = [];

async function readBody(req: IncomingMessage): Promise<any> {
  let raw = "";
  for await (const part of req) raw += part;
  return raw ? JSON.parse(raw) : {};
}

function listen(handler: (req: IncomingMessage, body: any) => unknown): Promise<Server> {
  return new Promise((done) => {
    const server = createServer(async (req, res) => {
      const body = handler(req, await readBody(req));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    });
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

const urlOf = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const ok = (result: unknown) => ({ status: "ok", time: 0, result });

function qdrantStub(req: IncomingMessage, body: any): unknown {
  const url = req.url ?? "";
  if (url.includes("/points/query")) {
    sparseTerms = body.prefetch.find((part: any) => part.using === "text").query.indices.length;
    return ok({ points: [] });
  }
  if (req.method !== "GET") {
    writes.push(`${req.method} ${url}`);
    if (Array.isArray(body.points)) upserts.push(...body.points);
    return ok(true);
  }
  if (url === "/collections") return ok({ collections: [{ name: COLLECTION }] });
  const dense = { size: DIM, distance: "Cosine" };
  return ok({
    status: "green",
    points_count: 1,
    config: {
      params: hybridCollection
        ? { vectors: { dense }, sparse_vectors: { text: { modifier: "idf" } } }
        : { vectors: dense },
    },
  });
}

function embedStub(_req: IncomingMessage, body: any): unknown {
  const count = Array.isArray(body.input) ? body.input.length : 1;
  const vector = new Float32Array(DIM).fill(0.5);
  const embedding = body.encoding_format === "base64"
    ? Buffer.from(vector.buffer).toString("base64")
    : [...vector];
  return {
    object: "list",
    model: body.model,
    data: Array.from({ length: count }, (_, index) => ({ object: "embedding", index, embedding })),
    usage: { prompt_tokens: 1, total_tokens: 1 },
  };
}

function config(): Config {
  return {
    repoRoot: scratch, nodeBin: process.execPath, qdrantUrl: urlOf(qdrant), collection: COLLECTION,
    embedUrl: `${urlOf(embed)}/v1`, embedModel: "stub", embedDimensions: DIM,
    embedKeyEnv: "EMBED_KEY", authHeader: "Authorization", authScheme: "Bearer",
    forkSha: "0000000", debounceMs: 5000, maxQueueMs: 20000, cloneId: "abcd1234",
    enableHybrid: true, searchLimit: 10,
  } as Config;
}

async function withUpstream<T>(
  args: (launched: string[]) => string[],
  use: (client: Client) => Promise<T>,
): Promise<T> {
  const { upstreamLaunch } = await import(build("upstream-bridge.js"));
  const launch = upstreamLaunch(config(), {
    PATH: process.env.PATH, HOME: scratch,
    EMBEDDING_MODEL: "stub", EMBEDDING_DIMENSIONS: String(DIM),
  }, "EXAMPLE");
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ ...launch, args: args(launch.args), stderr: "ignore" }));
  try {
    return await use(client);
  } finally {
    await client.close();
  }
}

beforeAll(async () => {
  const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
  execFileSync(process.execPath, [tsc, "-p", join(root, "tsconfig.json")], { stdio: "pipe" });
  scratch = mkdtempSync(join(tmpdir(), "qdrant-code-upstream-"));
  qdrant = await listen(qdrantStub);
  embed = await listen(embedStub);
}, 60_000);

afterAll(() => {
  qdrant?.close();
  embed?.close();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

beforeEach(() => {
  hybridCollection = true;
  sparseTerms = null;
  writes = [];
  upserts = [];
});

describe("real upstream process", () => {
  const search = (client: Client) =>
    client.callTool({ name: "hybrid_search", arguments: { collection: COLLECTION, query: QUERY } });

  it("control: finds no keyword terms in a Russian query without the preload", async () => {
    await withUpstream((args) => args.slice(-1), search);
    expect(sparseTerms).toBe(0);
  }, 30_000);

  it("finds every keyword term in a Russian query as launched by the adapter", async () => {
    await withUpstream((args) => args, search);
    expect(sparseTerms).toBe(5);
  }, 30_000);

  it("refuses to index into a dense collection before anything is written", async () => {
    hybridCollection = false;
    const { UpstreamBridge } = await import(build("upstream-bridge.js"));
    await withUpstream((args) => args, async (client) => {
      const bridge = new UpstreamBridge(config(), client as any);
      await expect(bridge.callTool("reindex_changes", { path: scratch })).rejects.toThrow("clear-index");
    });
    expect(writes).toEqual([]);
  }, 30_000);

  it("indexes the file path as keywords and leaves the stored text unchanged", async () => {
    const repo = join(scratch, "repo");
    const content = `# Notes\n\n${"Plain filler sentence without the file name. ".repeat(5)}`;
    mkdirSync(join(repo, "docs"), { recursive: true });
    writeFileSync(join(repo, "docs", "zebra-789.md"), content);
    await withUpstream((args) => args, (client) =>
      client.callTool({ name: "index_codebase", arguments: { path: repo } }));

    const sparse = join(dirname(upstreamEntry(root)), "embeddings", "sparse.js");
    const { BM25SparseVectorGenerator } = await import(pathToFileURL(sparse).href);
    const termIndex = (term: string) => new BM25SparseVectorGenerator().hashToken(term);
    const chunks = upserts.filter((point) => point.payload.relativePath === "docs/zebra-789.md");
    expect(chunks).toHaveLength(1);
    expect(chunks[0].vector.text.indices)
      .toEqual(expect.arrayContaining(["docs", "zebra", "789", "filler"].map(termIndex)));
    expect(chunks[0].payload.content).not.toContain("zebra");
  }, 30_000);
});

describe("upstream preload", () => {
  const tokenizer = "export class BM25SparseVectorGenerator { tokenize() {} }\n";

  it.each([
    ["the tokenizer", "export class Renamed {}\n", "BM25SparseVectorGenerator.tokenize not found"],
    ["the point writer", tokenizer, "QdrantManager.addPointsWithSparse not found"],
  ])("stops the process when upstream lacks %s", (_part, sparseSource, message) => {
    const fake = join(scratch, "fake-upstream");
    mkdirSync(join(fake, "embeddings"), { recursive: true });
    mkdirSync(join(fake, "qdrant"), { recursive: true });
    writeFileSync(join(fake, "package.json"), '{"type":"module"}');
    writeFileSync(join(fake, "embeddings", "sparse.js"), sparseSource);
    writeFileSync(join(fake, "qdrant", "client.js"), "export class QdrantManager {}\n");
    writeFileSync(join(fake, "index.js"), 'console.log("started");\n');
    const run = spawnSync(
      process.execPath,
      ["--import", build("upstream-preload.js"), join(fake, "index.js")],
      { encoding: "utf8" },
    );
    expect(run.stderr).toContain(message);
    expect(run.stdout).not.toContain("started");
    expect(run.status).not.toBe(0);
  });
});
