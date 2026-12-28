import type { Analysis } from "./analysis.ts";

export type Passage = { number: number; part: number; blankBefore: number; blankAfter: number; text: string };
// Bound each native text layout while preserving the paragraph numbers used
// by chapterJob. A continuation gets no extra indentation or paragraph gap.
export function readingPassages(body: string) {
  const rows: Passage[] = [];
  let number = 0, blankBefore = 0;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw;
    if (!line.trim()) { blankBefore++; continue; }
    number++;
    for (let start = 0, part = 0; start < line.length; part++) {
      let end = Math.min(line.length, start + 1600);
      if (end < line.length && /[\uD800-\uDBFF]/.test(line[end - 1])) end--;
      rows.push({ number, part, blankBefore: part ? 0 : blankBefore, blankAfter: 0, text: line.slice(start, end) });
      start = end;
    }
    blankBefore = 0;
  }
  if (rows.length) rows[rows.length - 1].blankAfter = blankBefore;
  return rows;
}
export function includesParagraph(
  node: Analysis["outline"][number],
  n: number,
) {
  return (
    !!node.startPara &&
    node.startPara <= n &&
    n <= (node.endPara ?? node.startPara)
  );
}

// The original assigns each paragraph once, in outline order. A later
// overlapping card can start on a different page than its first owned line.
export function insightAt(nodes: Analysis["outline"], n: number) {
  return nodes.find((row) => includesParagraph(row, n));
}
export function insightStart(nodes: Analysis["outline"], id: number) {
  const node = nodes.find((row) => row.id === id);
  if (!node?.startPara) return;
  let n = node.startPara;
  while (n <= (node.endPara ?? node.startPara)) {
    const owner = insightAt(nodes, n);
    if (!owner || owner === node) return n;
    n = (owner.endPara ?? n) + 1;
  }
}
