const digits = "零一二三四五六七八九";

// Shared with the TXT importer, which also accepts 两 in headings.
export function ordinal(raw: string) {
  if (/^\d+$/.test(raw)) return Number(raw);
  let total = 0,
    part = 0,
    current = 0;
  for (const digit of raw) {
    const unit = "十百千".indexOf(digit);
    if (unit >= 0) {
      part += (current || 1) * 10 ** (unit + 1);
      current = 0;
    } else if (digit === "万") {
      total += (part + current || 1) * 10000;
      current = part = 0;
    } else {
      current = digits.indexOf(digit === "两" ? "二" : digit);
      if (current < 0) return null;
    }
  }
  return total + part + current;
}

function chinese(n: number): string {
  if (n < 10) return digits[n];
  const unit = n >= 10000 ? 4 : String(n).length - 1;
  const scale = 10 ** unit;
  const rest = n % scale;
  const prefix = chinese(Math.floor(n / scale)) + "十百千万"[unit - 1];
  return rest
    ? prefix + (rest * 10 < scale ? "零" : "") + chinese(rest)
    : prefix;
}

// Follow the reference implementation's generateNextChapterTitle. A tie keeps the first
// highest chapter's numeral style. The descriptive suffix stays with its owner.
export function nextChapterTitle(titles: string[]) {
  return nextNumberedTitle(titles, "章");
}
export function nextVolumeTitle(titles: string[]) {
  return nextNumberedTitle(titles, "卷");
}
function nextNumberedTitle(titles: string[], unit: "章" | "卷") {
  let highest = 0,
    useChinese = unit === "卷";
  for (const title of titles) {
    const match = /^第(\d+|[零一二三四五六七八九十百千万]+)(章|卷)/.exec(title);
    if (!match || match[2] !== unit) continue;
    const number = ordinal(match[1]);
    if (number === null || !Number.isSafeInteger(number) || number <= highest)
      continue;
    highest = number;
    useChinese = !/^\d/.test(match[1]);
  }
  const next = (highest || titles.length) + 1;
  const text =
    useChinese && next < 100000000
      ? chinese(next).replace(/^一十/, "十")
      : String(next);
  return "第" + text + unit;
}
