import type { StudyRow } from "./studyWork.ts";

// Reserve a second line only when the chapter has a retry action.
export function studyLayout(rows: StudyRow[], scale: number) {
  let height = 0;
  const line = Math.ceil(22 * Math.max(1, scale));
  const items = rows.map((row) => {
    const top = height;
    height += line + 24 + (row.error ? line + 16 : 0);
    return { row, top, bottom: height };
  });
  return { height, items };
}

export function visibleChapters(
  layout: ReturnType<typeof studyLayout>,
  offset: number,
  viewport: number,
) {
  const { items, height } = layout;
  const top = Math.max(0, Math.min(offset, height - viewport));
  const buffer = Math.max(viewport, 460);
  let first = 0,
    end = items.length;
  while (first < end) {
    const mid = (first + end) >>> 1;
    if (items[mid].bottom <= top - buffer) first = mid + 1;
    else end = mid;
  }
  while (end < items.length && items[end].top < top + viewport + buffer) end++;
  return items.slice(first, end);
}
