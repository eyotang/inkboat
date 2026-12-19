import {credited} from "./net.ts";
import { type Library, count } from "./library.ts";
export function stats(data: Library) {
  const days = new Map<string, number>();
  for (const b of data.books)
    for (const c of b.chapters)
      for (const d of Object.keys(c.days))
        days.set(d, (days.get(d) ?? 0) + credited(c,d));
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
