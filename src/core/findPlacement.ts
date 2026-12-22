type Rect = { left: number; top: number; width: number; height: number };
type Frame = { width: number; height: number };

// The rich editor has already centered the match. If the line and popup
// share a column, try the largest free band first. Clamp both ends before
// accepting a scroll so that a chapter boundary can't hide part of the line.
export function matchScroll(
  panel: Rect,
  line: Rect,
  view: { top: number; height: number; scroll: number; limit: number },
) {
  if (
    line.left + line.width <= panel.left ||
    line.left >= panel.left + panel.width
  )
    return;
  const bottom = view.top + view.height;
  const bands = [
    [view.top, Math.min(bottom, panel.top - 8)],
    [Math.max(view.top, panel.top + panel.height + 8), bottom],
  ].sort(([a, b], [c, d]) => d - c - (b - a));
  for (const [start, end] of bands) {
    if (end - start < line.height) continue;
    const ideal = view.scroll + line.top + (line.height - start - end) / 2;
    const offset = Math.min(view.limit, Math.max(0, ideal));
    const y = line.top + view.scroll - offset;
    if (y >= start && y + line.height <= end) return offset;
  }
}

// Align using the first visible line of the match. Native scrolling can
// stop at a document edge when there is too little text to centre the hit.
export function avoidMatch(panel: Rect, line: Rect, frame: Frame) {
  const { left: x, top: y, width: w, height: h } = panel;
  const { left, top, width, height } = line;
  if (x + w <= left || y + h <= top || x >= left + width || y >= top + height)
    return;
  const choices = [
    { x: left - 8 - w, y },
    { x: left + width + 8, y },
    { x, y: top - 8 - h },
    { x, y: top + height + 8 },
  ];
  const cost = (p: { x: number; y: number }) =>
    Math.abs(x - p.x) + Math.abs(y - p.y);
  return choices
    .filter(
      (p) =>
        p.x >= 10 &&
        p.y >= 10 &&
        p.x + w <= frame.width - 10 &&
        p.y + h <= frame.height - 10,
    )
    .sort((a, b) => cost(a) - cost(b))[0];
}
