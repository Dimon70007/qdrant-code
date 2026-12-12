import { createHash } from "node:crypto";

export function collectionName(origin: string, cloneId: string): string {
  const id = `${origin}#${cloneId}`;
  return `code_${createHash("md5").update(id).digest("hex").slice(0, 8)}`;
}
