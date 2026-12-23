// The reference implementation stores UTF-16 lengths, including both units of a surrogate pair.
// Neither preference may alter the other measure or an existing baseline.
export type WordCountMode = "all" | "text";
type Preferences = { wordCountMode: WordCountMode; spaces?: boolean };
export const wordCountLabel = (mode: WordCountMode) =>
  mode === "text" ? "不含标点" : "含标点";
export function countWords(text?: string | null, mode: WordCountMode = "all") {
  return String(text ?? "").replace(
    mode === "text" ? /[^\p{L}\p{N}]+/gu : /\s+/g,
    "",
  ).length;
}
export function wordCounts(text: string) {
  return {
    wordCount: countWords(text),
    textWordCount: countWords(text, "text"),
  };
}
export function displayWords(text: string, prefs: Preferences) {
  return prefs.spaces && prefs.wordCountMode === "all"
    ? Array.from(text).length
    : countWords(text, prefs.wordCountMode);
}

// Draft objects are mutable. Compare the immutable body before reusing either
// count so a keystroke in one chapter never rescans a whole novel.
type Draft = { body: string };
type Cached = ReturnType<typeof wordCounts> & { body: string; spaces?: number };
const cache = new WeakMap<Draft, Cached>();
export function chapterCounts(c: Draft, body = c.body) {
  let row = cache.get(c);
  if (!row || row.body !== body) {
    row = { body, ...wordCounts(body) };
    cache.set(c, row);
  }
  return row;
}
export function chapterWords(c: Draft, prefs: Preferences) {
  const row = chapterCounts(c);
  if (prefs.wordCountMode === "text") return row.textWordCount;
  if (prefs.spaces) return (row.spaces ??= Array.from(row.body).length);
  return row.wordCount;
}
