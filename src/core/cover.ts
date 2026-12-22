export const sizes = [
  [512, 768],
  [768, 1152],
  [576, 1024],
  [768, 1024],
] as const;
export type CoverSize = (typeof sizes)[number];
export const styles = [
  "自动匹配",
  "水墨玄幻",
  "赛博修仙",
  "悬疑惊悚",
  "古言唯美",
  "都市写实",
  "二次元",
];
export const tones = {
  暖色: "#b06935",
  冷色: "#2c3e50",
  明亮: "#ffffff",
  暗黑: "#1d1e22",
  清新: "#67c23a",
};
export const colors = {
  月白: "#ffffff",
  夜墨: "#111111",
  赭石: "#b06935",
  绯红: "#d44d4d",
  青蓝: "#1677ff",
};
export const fonts = {
  宋体: "Songti SC",
  黑体: "PingFang SC",
  楷体: "Kaiti SC",
  书法: "STKaiti",
};
export const sizeLabel = ([w, h]: CoverSize) => w + " × " + h;
export const coverSize = (width: number, height: number) =>
  sizes.find(([w, h]) => w === width && h === height);
export function buildPrompt(raw: string, style: string, tone: string) {
  const text = raw.trim();
  if (!text) return "";
  const fields = [text];
  if (style && style !== styles[0] && !text.includes(style))
    fields.push(style + "风格");
  if (tone && tone !== styles[0] && !text.includes(tone))
    fields.push(tone + "色调");
  return fields.join("，");
}
export function hex(input: string) {
  const value = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(value)) return "#" + value.replace(/./g, "$&$&");
  if (/^[0-9a-f]{6}$/.test(value)) return "#" + value;
  return colors.月白;
}

export const layoutDefaults = (title = "") => ({
  title: title.slice(0, 120),
  author: "",
  titleEnabled: false,
  authorEnabled: false,
  font: "宋体" as keyof typeof fonts,
  size: 40,
  color: colors.月白,
  shadow: true,
  stroke: false,
  vertical: true,
  titleX: 0.64,
  titleY: 0.35,
  authorX: 0.5,
  authorY: 0.86,
  boxWidth: 0.52,
  boxHeight: 0.64,
});
export type Layout = ReturnType<typeof layoutDefaults>;
export const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));
export function moveLayer(
  l: Layout,
  layer: "title" | "author" | "resize",
  x: number,
  y: number,
): Partial<Layout> {
  if (layer === "resize") {
    const w = clamp(l.boxWidth + x, 0.2, 1),
      h = clamp(l.boxHeight + y, 0.16, 1);
    return {
      boxWidth: w,
      boxHeight: h,
      titleX: clamp(l.titleX + (w - l.boxWidth) / 2, w / 2, 1 - w / 2),
      titleY: clamp(l.titleY + (h - l.boxHeight) / 2, h / 2, 1 - h / 2),
    };
  }
  if (layer === "author")
    return {
      authorX: clamp(l.authorX + x, 0.08, 0.92),
      authorY: clamp(l.authorY + y, 0.05, 0.95),
    };
  return {
    titleX: clamp(l.titleX + x, l.boxWidth / 2, 1 - l.boxWidth / 2),
    titleY: clamp(l.titleY + y, l.boxHeight / 2, 1 - l.boxHeight / 2),
  };
}

// The same line breaks are used in the native canvas and the saved PNG.
export function titleGrid(
  text: string,
  vertical: boolean,
  columns: number,
  rows: number,
) {
  const perLine = vertical ? rows : columns;
  return text
    .trim()
    .split(/\r?\n/)
    .flatMap((part) => {
      const letters = Array.from(part);
      const lines: string[][] = [];
      for (let i = 0; i < letters.length; i += perLine)
        lines.push(letters.slice(i, i + perLine));
      return lines.length ? lines : [[]];
    });
}

export type CoverRecord = {
  title: string;
  url: string;
  time: number;
  width: number;
  height: number;
};
export function readHistory(raw: string) {
  const rows = JSON.parse(raw) as CoverRecord[];
  if (
    !Array.isArray(rows) ||
    rows.length > 8 ||
    rows.some(
      (row) =>
        !row ||
        !Number.isSafeInteger(row.time) ||
        row.time < 0 ||
        typeof row.title !== "string" ||
        !coverSize(row.width, row.height) ||
        typeof row.url !== "string" ||
        row.url.length > 2796250 ||
        !/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(row.url),
    )
  )
    throw Error("封面记录格式错误");
  return rows;
}
