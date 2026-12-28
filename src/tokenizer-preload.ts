// Loaded with `node --import` before the upstream entry: upstream's own tokenizer is ASCII-only.
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { tokenize } from "./tokenizer.js";

const sparse = join(dirname(process.argv[1]), "embeddings", "sparse.js");
const { BM25SparseVectorGenerator } = await import(pathToFileURL(sparse).href);
if (typeof BM25SparseVectorGenerator?.prototype?.tokenize !== "function") {
  throw new Error(`BM25SparseVectorGenerator.tokenize not found in ${sparse}: refusing ASCII-only keyword search`);
}
BM25SparseVectorGenerator.prototype.tokenize = tokenize;
