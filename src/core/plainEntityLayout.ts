import {
  entityWindow,
  type EntityGroup,
  type EntitySpan,
} from "./entityHighlights.ts";

type Line = {
  text: string;
  bounds: {
    origin: { x: number; y: number };
    size: { width: number; height: number };
  };
};
export type EntityHit = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  group: EntityGroup;
};

// Native line fragments may include the paragraph separator. It advances the
// manuscript offset but contributes no width to the last glyph on the line.
export function entityLines(text: string, lines: Line[]) {
  let at = 0;
  return lines.map(({ bounds, text: fragment }) => {
    const start = text.indexOf(fragment, at);
    if (start >= 0) at = start + fragment.length;
    return { bounds, start, text: fragment.replace(/[\r\n]+$/, "") };
  });
}

export function entityHits(
  rows: ReturnType<typeof entityLines>,
  list: EntitySpan[],
  frame: { size: number; offset: number; height: number; left: number },
  measure: (glyph: string) => number,
) {
  const { size, offset, height, left } = frame;
  const hits: EntityHit[] = [];
  const widths = new Map<string, number>();
  function advance(glyph: string) {
    if (/^[\p{Script=Han}，。？！、：；（）《》…—]$/u.test(glyph))
      return size * 1.05;
    let w = widths.get(glyph);
    if (w === undefined) {
      w = measure(glyph) + size * 0.05;
      widths.set(glyph, w);
    }
    return w;
  }
  // Only project visible lines, even when a chapter contains thousands of names.
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1,
      box = rows[mid].bounds;
    if (box.origin.y + box.size.height + offset < 0) lo = mid + 1;
    else hi = mid;
  }
  for (let row = lo; row < rows.length; row++) {
    const { bounds, text, start } = rows[row];
    const y = bounds.origin.y + (bounds.size.height - size) / 2;
    if (y + offset > height) break;
    if (start < 0 || text.includes("\n") || y + offset + size < 0 || !text)
      continue;
    const { first, after } = entityWindow(list, start, start + text.length);
    if (first === after) continue;
    // Keep UTF-16 offsets, but count a supplementary glyph only once. Normalize
    // against Text's actual width to account for font substitution and kerning.
    const prefix = [0];
    let total = 0;
    for (const glyph of text) {
      if (glyph.length === 2) prefix.push(total);
      total += advance(glyph);
      prefix.push(total);
    }
    const scale = bounds.size.width / (total || 1);
    const edge = (at: number) =>
      left +
      bounds.origin.x +
      prefix[Math.min(text.length, Math.max(0, at - start))] * scale;
    for (let i = first; i < after; i++) {
      const { from, to, group } = list[i];
      hits.push({
        left: edge(from),
        right: edge(to),
        top: y - 2,
        bottom: y + size + 3,
        group,
      });
    }
  }
  return hits;
}
