// Loaded with `node --import` before the upstream entry. Upstream's keyword search is ASCII-only
// and ignores file paths; both are fixed here, inside its process.
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { tokenize } from "./tokenizer.js";

async function upstreamClass(file: string, name: string, method: string): Promise<any> {
  const path = join(dirname(process.argv[1]), file);
  const type = (await import(pathToFileURL(path).href))[name];
  if (typeof type?.prototype?.[method] !== "function") {
    throw new Error(`${name}.${method} not found in ${path}: refusing to start with degraded keyword search`);
  }
  return type;
}

const Generator = await upstreamClass("embeddings/sparse.js", "BM25SparseVectorGenerator", "tokenize");
Generator.prototype.tokenize = tokenize;

const Manager = await upstreamClass("qdrant/client.js", "QdrantManager", "addPointsWithSparse");
const addPointsWithSparse = Manager.prototype.addPointsWithSparse;

function withPathKeywords(point: any): any {
  const { relativePath, content } = point.payload ?? {};
  if (!relativePath || !content) return point; // index marker, git history
  return { ...point, sparseVector: Generator.generateSimple(`${relativePath}\n${content}`) };
}

Manager.prototype.addPointsWithSparse = function (collection: string, points: any[]): Promise<void> {
  return addPointsWithSparse.call(this, collection, points.map(withPathKeywords));
};
