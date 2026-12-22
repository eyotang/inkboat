import { dailyStats, statLabel } from "./calendar.ts";
import { chapterWords } from "./wordCount.ts";
import { type Library } from "./library.ts";
export function stats(data: Library) {
  const days = dailyStats(data.books, data.preferences.wordCountMode);
  return (
    [...days]
      .sort()
      .reverse()
      .map(
        ([day, n]) =>
          day +
          "   " +
          (n.total === null ? "" : "+") +
          statLabel(n.total) +
          " 字",
      )
      .join("\n") || "暂无记录"
  );
}
export function ranking(data: Library) {
  return data.books
    .map((b) => ({
      title: b.name,
      n: b.chapters.reduce((n, c) => n + chapterWords(c, data.preferences), 0),
    }))
    .sort((a, b) => b.n - a.n)
    .map((r, i) => String(i + 1) + "  " + r.title + "  " + r.n + " 字")
    .join("\n");
}
