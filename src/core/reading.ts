export const voices = ["Tingting", "Sinji", "Meijia", "Samantha"];
export const rates = [140, 180, 220, 260];
export function segment(text: string, start: number) {
  let end = Math.min(text.length, start + 120);
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  const sample = text.slice(start, end);
  if (end < text.length) {
    const breakAt = Math.max(
      ...["。", "！", "？", "\n", ". ", "；"].map((s) => sample.lastIndexOf(s)),
    );
    if (breakAt >= 20) end = start + breakAt + 1;
  }
  return {
    end,
    value: text
      .slice(start, end)
      .replaceAll("[[", "［［")
      .replaceAll("\0", " "),
  };
}
