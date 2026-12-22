import { paragraphs, type Analysis } from "./analysis.ts";

export type Passage = { number: number; part: number; text: string };
// Bound each native text layout while preserving the paragraph numbers used
// by chapterJob. A continuation gets no extra indentation or paragraph gap.
export function readingPassages(body: string) {
  const rows: Passage[] = [];
  paragraphs(body).forEach((line, index) => {
    for (let start = 0, part = 0; start < line.length; part++) {
      let end = Math.min(line.length, start + 1600);
      if (end < line.length && /[\uD800-\uDBFF]/.test(line[end - 1])) end--;
      rows.push({ number: index + 1, part, text: line.slice(start, end) });
      start = end;
    }
  });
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
