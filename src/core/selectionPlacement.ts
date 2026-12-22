export type SelectionPoint = { x: number; y: number; height: number };
export type SelectionBox = { first: SelectionPoint; last: SelectionPoint };
export type EditorFrame = {
  width: number;
  height: number;
  top: number;
  left: number;
};

// The menu and the document use different origins. Include the space above
// the title in the placement decision, without inserting a row into the text.
export function selectionPlacement(
  frame: EditorFrame,
  selection: SelectionBox,
  menu: { width: number; height: number },
  windowWidth: number,
) {
  const { first, last } = selection;
  const upper = frame.top + first.y,
    lower = frame.top + last.y + last.height;
  const above = upper - 10 + 8,
    below = frame.height - lower - 10;
  const flip = above >= menu.height || (below < menu.height && above >= below);
  const x = frame.left + (first.x + last.x - menu.width) / 2;
  return {
    left: Math.max(8, Math.min(x, windowWidth - menu.width - 8)) - frame.left,
    top: Math.max(
      -8,
      Math.min(
        flip ? upper - 10 - menu.height : lower + 10,
        frame.height - menu.height,
      ),
    ),
    above: flip,
    visible: lower >= frame.top && upper <= frame.height,
  };
}

// Plain Input reports its moving caret only. Use the measured start caret if
// available (pointer or Shift-selection), otherwise estimate the opposite end.
export function plainBox(
  body: string,
  start: number,
  end: number,
  point: SelectionPoint,
  anchor: { at: number; point: SelectionPoint } | undefined,
  width: number,
  step: number,
): SelectionBox {
  if (anchor?.at === start) return { first: anchor.point, last: point };
  if (anchor?.at === end) return { first: point, last: anchor.point };
  const line = body.slice(
    start,
    Math.min(end, start + Math.ceil(width / step) + 1),
  );
  const columns = Array.from(line).reduce(
    (w, c) => w + (/^[\x00-\x7f]$/.test(c) ? 0.55 : 1),
    0,
  );
  const span = step * columns;
  if (line.includes("\n") || span > width)
    return { first: { ...point, x: width - point.x }, last: point };
  return { first: { ...point, x: Math.max(0, point.x - span) }, last: point };
}
