import { mix, type themes, type PaletteName } from "./skin.ts";

export type CoverLocation = "shelf" | "grid" | "list";
const sizes = {
  shelf: [12, 10.5, 9.5],
  grid: [17, 15, 13],
  list: [15, 13, 11.5],
};

// Vertical-rl fills each column from the top, with the first column on the
// right. Centre each column vertically, including the shorter final run.
export function coverTitle(
  name: string,
  location: CoverLocation,
  width: number,
  scale = 1,
) {
  const chars = Array.from(name.trim().replace(/[\r\n]+/g, " ") || "作品");
  const tier = chars.length >= 18 ? 2 : chars.length >= 12 ? 1 : 0;
  const shelf = location === "shelf",
    small = width < 70;
  const fontSize = small
    ? Math.min(10, sizes[location][tier])
    : sizes[location][tier];
  const advance = fontSize + (tier === 2 ? 0 : tier === 1 ? 1 : shelf ? 2 : 3);
  const columnWidth = fontSize * (tier === 2 ? 1.22 : 1.32) * scale;
  const top = small ? 4 : shelf ? 10 : 15;
  const right = small ? 4 : shelf ? 6 : 8;
  const rows = Math.max(
    1,
    Math.floor((Math.floor(width * 1.5) - 2 * top) / (advance * scale)),
  );
  const maxColumns = Math.max(1, Math.floor((width - 2 * right) / columnWidth));
  const capacity = rows * maxColumns;
  if (chars.length > capacity) chars.splice(capacity - 1, Infinity, "…");
  const columns: string[] = [];
  for (let i = 0; i < chars.length; i += rows)
    columns.unshift(chars.slice(i, i + rows).join("\n"));
  return { columns, fontSize, advance, columnWidth, right, top };
}

export function coverColors(
  theme: (typeof themes)[PaletteName],
  night: boolean,
) {
  return {
    paper: mix(theme.paper, theme.accent, night ? 0.14 : 0.12),
    edge: mix(theme.paper, theme.accent, night ? 0.28 : 0.16),
    tint:
      mix(theme.paper, theme.accent, night ? 0.3 : 0.24) +
      (night ? "9e" : "75"),
    filter:
      "grayscale(1) contrast(0.9) brightness(" + (night ? 0.62 : 1.08) + ")",
    opacity: night ? 0.58 : 0.72,
  };
}
