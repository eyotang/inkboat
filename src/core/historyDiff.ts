export type Segment = { text: string; changed: boolean };
export type DiffLine = {
  type: "same" | "removed" | "added";
  text: string;
  oldLine?: number;
  newLine?: number;
  segments?: Segment[];
};

// A single typed buffer bounds allocation independently of paragraph shape.
// Ties prefer removals, matching the source editor's line pairing.
function common(left: string[], right: string[], limit: number) {
  if (!left.length || !right.length || left.length * right.length > limit)
    return;
  const width = right.length + 1;
  const table = new Uint32Array((left.length + 1) * width);
  for (let i = left.length - 1; i >= 0; i--)
    for (let j = right.length - 1; j >= 0; j--) {
      const k = i * width + j;
      table[k] =
        left[i] === right[j]
          ? 1 + table[k + width + 1]
          : Math.max(table[k + 1], table[k + width]);
    }
  return {
    length: table[0],
    remove: (i: number, j: number) =>
      table[(i + 1) * width + j] >= table[i * width + j + 1],
  };
}
function inline(a: DiffLine, b: DiffLine) {
  if (a.text.length * b.text.length > 1_000_000) return;
  const left = Array.from(a.text),
    right = Array.from(b.text);
  const dp = common(left, right, 250000);
  if (!dp || dp.length / Math.max(left.length, right.length) < 0.35) return;
  const old: Segment[] = [],
    current: Segment[] = [];
  function push(parts: Segment[], text: string, changed: boolean) {
    const last = parts.at(-1);
    if (last?.changed === changed) last.text += text;
    else parts.push({ text, changed });
  }
  let i = 0,
    j = 0;
  while (i < left.length || j < right.length) {
    if (left[i] === right[j]) {
      push(old, left[i++], false);
      push(current, right[j++], false);
    } else if (j === right.length || (i < left.length && dp.remove(i, j)))
      push(old, left[i++], true);
    else push(current, right[j++], true);
  }
  a.segments = old;
  b.segments = current;
}
const lines = (text: string) => (text ? text.split(/\r\n|\n|\r/) : []);
export function historyDiff(before: string, after: string) {
  const rows: DiffLine[] = [];
  if (before === after) return rows;
  const left = lines(before),
    right = lines(after);
  let first = 0,
    end = left.length,
    stop = right.length;
  function same(i: number, j: number) {
    rows.push({ type: "same", text: left[i], oldLine: i + 1, newLine: j + 1 });
  }
  while (first < end && first < stop && left[first] === right[first]) {
    same(first, first);
    first++;
  }
  while (end > first && stop > first && left[end - 1] === right[stop - 1]) {
    end--;
    stop--;
  }
  // Very large changed spans fall back to ordered deletions and additions.
  // The common prefix and suffix still stay visible with correct line numbers.
  const dp = common(
    left.slice(first, end),
    right.slice(first, stop),
    2_000_000,
  );
  let i = first,
    j = first;
  while (i < end || j < stop) {
    if (i < end && j < stop && left[i] === right[j]) same(i++, j++);
    else if (
      j === stop ||
      (i < end && (!dp || dp.remove(i - first, j - first)))
    )
      rows.push({ type: "removed", text: left[i], oldLine: ++i });
    else rows.push({ type: "added", text: right[j], newLine: ++j });
  }
  while (i < left.length) same(i++, j++);
  let budget = 4_000_000;
  for (let at = 0; at < rows.length && budget > 0; ) {
    if (rows[at].type !== "removed") {
      at++;
      continue;
    }
    const old = at;
    while (rows[at]?.type === "removed") at++;
    const current = at;
    while (rows[at]?.type === "added") at++;
    for (let k = 0; k < Math.min(current - old, at - current); k++) {
      const a = rows[old + k],
        b = rows[current + k];
      if (!a.text || !b.text || a.text.length * b.text.length > 1_000_000)
        continue;
      budget -= a.text.length * b.text.length;
      if (budget < 0) break;
      inline(a, b);
    }
  }
  return rows;
}
