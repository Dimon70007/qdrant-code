import snowball from "snowball-stemmers";

const russian = snowball.newStemmer("russian");

/** Split text into keyword terms; purely Russian words are reduced to their stem. */
export function tokenize(text: string): string[] {
  const words = text.normalize("NFKC").toLowerCase().replaceAll("ё", "е").match(/[\p{L}\p{N}_]+/gu) ?? [];
  return words.map((word) => (/^[а-я]+$/.test(word) ? russian.stem(word) : word));
}
