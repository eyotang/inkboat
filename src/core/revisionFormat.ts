import type { DocumentNode } from "./textBlocks.ts";
import { mergeRuns, patchNested, sliceRuns, textBlocks } from "./textBlocks.ts";

export const chapterDraftLimit = 150000;
export type RevisionRange = { start: number; end: number };
export function validRevisionRange(r: RevisionRange) {
  return (
    !!r &&
    Number.isSafeInteger(r.start) &&
    Number.isSafeInteger(r.end) &&
    r.start >= 0 &&
    r.start < r.end &&
    r.end <= chapterDraftLimit
  );
}
function paragraph(text: string): DocumentNode {
  return text
    ? { type: "paragraph", content: [{ type: "text", text }] }
    : { type: "paragraph" };
}

// The candidate UI shows the whole chapter. A change to either side of a
// selection must never silently turn an approved range into a whole rewrite.
export function insertedPassage(
  body: string,
  output: string,
  range: RevisionRange,
) {
  const { start, end } = range;
  const stop = output.length - (body.length - end);
  if (
    !validRevisionRange(range) ||
    end > body.length ||
    stop <= start ||
    !output.startsWith(body.slice(0, start)) ||
    !output.endsWith(body.slice(end))
  )
    return;
  const text = output.slice(start, stop);
  return text.trim() ? text : undefined;
}

// Mirrors pi_prose_range. Keep the outside runs untouched and never inherit
// the selected text's marks (especially links) on generated prose.
export function revisionDocument(
  body: string,
  doc: DocumentNode | null,
  output: string,
  range?: RevisionRange,
): DocumentNode | null | undefined {
  if (!range)
    return doc
      ? { type: "doc", content: output.split("\n").map(paragraph) }
      : undefined;
  const insert = insertedPassage(body, output, range);
  if (!insert) return null;
  if (!doc) return undefined;
  const changed = patchNested(
    { body, doc },
    range.start,
    range.end,
    insert,
    ({ doc, body: local }, start, end, text) => {
      const first = doc.content![0],
        last = doc.content!.at(-1)!;
      const rows = textBlocks(doc, local);
      const head = sliceRuns(first, 0, start);
      const tail = sliceRuns(last, end - rows.at(-1)!.offset, Infinity);
      const parts = text.split("\n");
      return {
        ...doc,
        content: parts.map((line, i) => {
          const row = {
            ...(i === 0
              ? first
              : i === parts.length - 1
                ? last
                : paragraph("")),
          };
          const content = [
            ...(i ? [] : head),
            ...(paragraph(line).content ?? []),
            ...(i === parts.length - 1 ? tail : []),
          ];
          if (content.length) row.content = mergeRuns(content);
          else delete row.content;
          return row;
        }),
      };
    },
  );
  return changed && textBlocks(changed, output).length ? changed : null;
}
