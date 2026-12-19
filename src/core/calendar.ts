import type { Library } from "./library.ts";
export function monthGrid(data: Library, date: Date, current: boolean) {
  const year = date.getFullYear(),
    month = date.getMonth();
  const prefix = year + "-" + String(month + 1).padStart(2, "0") + "-";
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const last = new Date(year, month + 1, 0).getDate();
  const totals = Array<number>(last).fill(0);
  let ai = 0;
  for (const b of current ? [data.books[data.index]] : data.books)
    for (const c of b.chapters)
      totals.forEach((_, i) => {
        const key = prefix + String(i + 1).padStart(2, "0");
        totals[i] += c.days[key] ?? 0;
        ai += c.aiDays?.[key] ?? 0;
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
    ai,
    other: totals.reduce((n, v) => n + v, 0) - ai,
  };
}

export function activity(data: Library, current: boolean, now = new Date()) {
  const days = new Map<string, number>();
  for (const b of current ? [data.books[data.index]] : data.books)
    for (const c of b.chapters)
      for (const [key, n] of Object.entries(c.days))
        days.set(key, (days.get(key) ?? 0) + n);
  const value = (ago: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    return (
      days.get(
        [
          d.getFullYear(),
          String(d.getMonth() + 1).padStart(2, "0"),
          String(d.getDate()).padStart(2, "0"),
        ].join("-"),
      ) ?? 0
    );
  };
  let streak = 0;
  while (streak < days.size && value(streak) > 0) streak++;
  const week = Array.from({ length: 7 }, (_, i) => value(6 - i));
  const max = Math.max(1, ...week);
  return { today: value(0), streak, week, max };
}
