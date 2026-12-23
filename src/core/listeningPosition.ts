import {
  includesHeading,
  sentenceIndex,
  sentenceStarts,
  sentenceText,
} from "./reading.ts";

export type ListeningVisit = {
  book: number;
  created: number;
  chapter: string;
  index: number;
  body?: boolean;
  time?: number;
};
type Chapter = { body: string; title: string; listen: number };
type Row = Record<string, unknown>;

// The reference implementation v2 uses cleaned UTF-16 offsets. The editor always retains the
// original manuscript, including indentation, CRLFs and zero-width marks.
function script(c: Chapter, readTitle: boolean) {
  const text = c.body
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const title = c.title.trim() || "未命名章节";
  const starts = sentenceStarts(text, true);
  // Align by visible UTF-16 units, not by sentence number. Long lines can
  // split differently after removing indentation or invisible characters.
  const silent = /[\s\u200b-\u200d\ufeff]/;
  let source = 0,
    clean = 0;
  const raw = starts.map((start) => {
    while (clean < start) {
      if (!silent.test(text[clean])) {
        while (source < c.body.length && silent.test(c.body[source])) source++;
        source++;
      }
      clean++;
    }
    while (source < c.body.length && silent.test(c.body[source])) source++;
    return source;
  });
  const lines = starts.map((start, i) => ({
    start,
    offset: raw[i],
    display: sentenceText(text, starts, i),
    body: true,
  }));
  if (includesHeading(text, title, readTitle))
    lines.unshift({ start: 0, offset: 0, display: title, body: false });
  const value = ["v2", readTitle ? "title:on" : "title:off", title, text].join(
    "\0",
  );
  let hash = 5381;
  for (let i = 0; i < value.length; i++)
    hash = (hash * 33 + value.charCodeAt(i)) | 0;
  return {
    lines,
    raw,
    title,
    textLength: text.length,
    signature: (hash >>> 0).toString(16) + "-" + value.length,
  };
}
export function captureListening(
  c: Chapter,
  body: boolean,
  readTitle: boolean,
) {
  const { lines, raw, title, textLength, signature } = script(c, readTitle);
  if (!lines.length) return;
  const segmentIndex =
    !body && !c.listen && !lines[0].body
      ? 0
      : Math.min(
          lines.length - 1,
          sentenceIndex(raw, c.listen) + Number(!lines[0].body),
        );
  const line = lines[segmentIndex];
  return {
    chapterTitle: title,
    segmentIndex,
    charOffset: line.start,
    textLength,
    signature,
    snippet: line.display.slice(0, 16),
    finished: c.listen === c.body.length,
  };
}
export function resolveListening(c: Chapter, row: Row, readTitle: boolean) {
  const { lines, textLength, signature } = script(c, readTitle);
  if (!lines.length) return;
  if (row.finished === true) return { body: true, offset: c.body.length };
  const number = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  if (signature === row.signature)
    return lines[Math.min(number(row.segmentIndex), lines.length - 1)];
  const snippet = String(row.snippet ?? "").replace(/\s+/g, "");
  const match =
    snippet &&
    lines.find((l) => l.display.replace(/\s+/g, "").includes(snippet));
  if (match) return match;
  const at = number(row.charOffset);
  return (
    lines.find(
      (l) => l.body && at >= l.start && at < l.start + l.display.length,
    ) ?? lines[at >= textLength ? lines.length - 1 : 0]
  );
}
