import { type Library, count } from "./library";
export function stats(data: Library) {
  const days = new Map<string, number>();
  for (const b of data.books)
    for (const c of b.chapters)
      for (const [d, n] of Object.entries(c.days))
        days.set(d, (days.get(d) ?? 0) + n);
  return (
    [...days]
      .sort()
      .reverse()
      .map(([day, n]) => day + "   +" + n + " 字")
      .join("\n") || "暂无记录"
  );
}
export function ranking(data: Library) {
  return data.books
    .map((b) => ({
      title: b.name,
      n: b.chapters.reduce((n, c) => n + count(c.body), 0),
    }))
    .sort((a, b) => b.n - a.n)
    .map((r, i) => String(i + 1) + "  " + r.title + "  " + r.n + " 字")
    .join("\n");
}
export function clickWave() {
  const a = new Uint8Array(844),
    v = new DataView(a.buffer);
  function tag(i: number, s: string) {
    for (let j = 0; j < s.length; j++) a[i + j] = s.charCodeAt(j);
  }
  tag(0, "RIFF");
  tag(8, "WAVEfmt ");
  tag(36, "data");
  for (const [i, n] of [
    [4, 836],
    [16, 16],
    [20, 65537],
    [24, 16000],
    [28, 32000],
    [32, 1048578],
    [40, 800],
  ])
    v.setUint32(i, n, true);
  for (let i = 0; i < 400; i++)
    v.setInt16(44 + 2 * i, 6000 * Math.sin(i * 0.52) * Math.exp(-i / 65), true);
  return a;
}
