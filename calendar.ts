import type { Library } from "./library";
export function monthGrid(data: Library, date: Date, current: boolean) {
  const year = date.getFullYear(),
    month = date.getMonth();
  const prefix = year + "-" + String(month + 1).padStart(2, "0") + "-";
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const last = new Date(year, month + 1, 0).getDate();
  const totals = Array<number>(last).fill(0);
  for (const b of current ? [data.books[data.index]] : data.books)
    for (const c of b.chapters)
      totals.forEach((_, i) => {
        totals[i] += c.days[prefix + String(i + 1).padStart(2, "0")] ?? 0;
      });
  const cells = [
    ...Array<number>(first).fill(0),
    ...totals.map((_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(0);
  return {
    title:
      year +
      " 年 " +
      (month + 1) +
      " 月 · " +
      totals.reduce((a, b) => a + b, 0) +
      " 字 · " +
      totals.filter(Boolean).length +
      " 天",
    weeks: Array.from({ length: cells.length / 7 }, (_, i) =>
      cells.slice(i * 7, i * 7 + 7),
    ),
    totals,
  };
}
