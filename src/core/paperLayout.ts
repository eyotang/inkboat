// All positions are in layout points, except text offsets (native UTF-16).
export type FontDimension = "fontSize" | "lineHeight" | "contentWidth";
type Typography = {
  fontSize: number;
  lineHeight: number;
  fontLineHeight?: number;
};

// Keep the original multiplier independently of the whole-point height
// used by earlier libraries. Two settings ticks can share the same height.
export function validLineRatio(value: unknown): value is number {
  return (
    typeof value === "number" &&
    value >= 1.4 &&
    value <= 3 &&
    Number.isInteger(value * 20)
  );
}

// Round after multiplication by an integer tick (25 × 2.3 is 57.5).
export function ratioHeight(fontSize: number, ratio: number, density = 1) {
  return Math.round((fontSize * (ratio * 20) * density) / 20) / density;
}

export function storedRatio(style: Typography) {
  const ratio = style.fontLineHeight;
  return validLineRatio(ratio) &&
    ratioHeight(style.fontSize, ratio) === style.lineHeight
    ? ratio
    : 0;
}

export function fontStep(style: Typography) {
  const exact = storedRatio(style);
  return exact
    ? exact * 10
    : Math.max(
        14,
        Math.min(30, Math.round((style.lineHeight * 10) / style.fontSize)),
      );
}

export function layoutLineHeight(style: Typography, density: number) {
  const ratio = storedRatio(style);
  if (!ratio || !(density > 0) || !Number.isFinite(density))
    return style.lineHeight;
  return ratioHeight(style.fontSize, ratio, density);
}

export function adjustTypography(
  style: Typography & { contentWidth: number },
  key: FontDimension,
  value: number,
) {
  if (!Number.isFinite(value)) return;
  const tick = Math.round(value);
  if (key === "contentWidth") {
    style.contentWidth = Math.max(30, Math.min(100, tick));
    return;
  }
  const step =
    key === "lineHeight" ? Math.max(14, Math.min(30, tick)) : fontStep(style);
  if (key === "fontSize") style.fontSize = Math.max(12, Math.min(28, tick));
  style.fontLineHeight = step / 10;
  style.lineHeight = ratioHeight(style.fontSize, style.fontLineHeight);
}

export function gridStart(step: number, scrollY: number) {
  // Stroke a 1pt line just inside the bottom of every row. Do not accumulate
  // rounding errors for scaled fonts, or redraw off-screen rows.
  const fraction = ((scrollY % step) + step) % step;
  return step - fraction - 0.5;
}

// Round the grid relative to the nearest laid-out paragraph. AppKit
// rounds even and odd line counts differently when the leading is fractional.
export function gridRows(
  step: number,
  top: number,
  scroll: number,
  height: number,
  paragraphTop?: (y: number) => number | undefined,
) {
  const rows: number[] = [];
  if (!(step >= 1) || !Number.isFinite(step) || !Number.isFinite(height))
    return rows;
  const offset = scroll - top;
  let line = Math.max(0, -offset) + gridStart(step, Math.max(0, offset));
  // A previous row can snap back into view after many wrapped paragraphs.
  if (paragraphTop && offset >= step) line -= step;
  while (line < height + step) {
    if (paragraphTop) {
      const anchor = paragraphTop(scroll + line - step / 2);
      if (anchor !== undefined && Number.isFinite(anchor)) {
        const phase = anchor - scroll - 0.5;
        line = phase + Math.round((line - phase) / step) * step;
      }
    }
    if (line > -0.5 && line < height + 0.5) rows.push(line);
    line += step;
  }
  return rows;
}

export function paragraphAt(body: string, head: number) {
  const pos = Math.max(0, Math.min(body.length, head));
  const start = pos ? body.lastIndexOf("\n", pos - 1) + 1 : 0;
  const end = body.indexOf("\n", pos);
  return {
    text: body.slice(start, end < 0 ? body.length : end),
    offset: pos - start,
  };
}

export type FocusBox = { y: number; height: number };
export function plainBlock(
  y: number,
  step: number,
  paragraphHeight: number,
  prefixHeight: number,
): FocusBox {
  const rows = Math.max(1, Math.round(paragraphHeight / step));
  const row = Math.max(
    0,
    Math.min(rows - 1, Math.round(prefixHeight / step) - 1),
  );
  return {
    y: Math.max(0, Math.round(y / step) - row) * step,
    height: rows * step,
  };
}

// The mask belongs to the editor alone. The grid, backing image and
// floating UI must not disappear when the paragraph is off screen.
export function focusMask(box: FocusBox) {
  const bottom = box.y + box.height;
  return `linear-gradient(180deg, #00000059 ${box.y}px, #000 ${box.y}px, #000 ${bottom}px, #00000059 ${bottom}px)`;
}
