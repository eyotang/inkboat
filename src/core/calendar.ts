import { credited } from "./net.ts";
import type { Library } from "./library.ts";
export function monthGrid(data: Library, date: Date, current: boolean) {
  const year = date.getFullYear(),
    month = date.getMonth();
  const prefix = year + "-" + String(month + 1).padStart(2, "0") + "-";
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const last = new Date(year, month + 1, 0).getDate();
  const totals = Array<number>(last).fill(0);
  const models = Array<number>(last).fill(0);
  let gross = 0,
    ai = 0,
    keys = 0,
    pasted = 0;
  for (const b of current ? [data.books[data.index]] : data.books)
    for (const c of b.chapters)
      totals.forEach((_, i) => {
        const key = prefix + String(i + 1).padStart(2, "0");
        gross += c.days[key] ?? 0;
        totals[i] += credited(c, key);
        models[i] += c.aiDays?.[key] ?? 0;
        ai += c.aiDays?.[key] ?? 0;
        keys += c.keyDays?.[key] ?? 0;
        pasted += c.pasteDays?.[key] ?? 0;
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
    gross,
    totals,
    models,
    keys,
    pasted,
    ai,
    other: totals.reduce((n, v) => n + v, 0) - ai,
  };
}

export function activity(
  data: Library,
  current: boolean,
  now = new Date(),
  range: 7 | 15 | 30 = 7,
) {
  const gross = new Map<string, number>();
  const aiDays = new Map<string, number>();
  const days = new Map<string, number>(),
    keys = new Map<string, number>(),
    pasted = new Map<string, number>();
  for (const b of current ? [data.books[data.index]] : data.books)
    for (const c of b.chapters)
      for (const [key, n] of Object.entries(c.days)) {
        aiDays.set(key, (aiDays.get(key) ?? 0) + (c.aiDays?.[key] ?? 0));
        gross.set(key, (gross.get(key) ?? 0) + n);
        days.set(key, (days.get(key) ?? 0) + credited(c, key));
        keys.set(key, (keys.get(key) ?? 0) + (c.keyDays?.[key] ?? 0));
        pasted.set(key, (pasted.get(key) ?? 0) + (c.pasteDays?.[key] ?? 0));
      }
  const value = (ago: number, series = days) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    return (
      series.get(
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
  const series = Array.from({ length: range }, (_, i) => {
    const ago = range - 1 - i;
    const ai = value(ago, aiDays),
      total = value(ago);
    return { ai, other: total - ai, total };
  });
  const max = Math.max(1, ...series.map((x) => x.total));
  return {
    today: value(0),
    todayGross: value(0, gross),
    todayAI: value(0, aiDays),
    todayKeys: value(0, keys),
    todayPasted: value(0, pasted),
    streak,
    week,
    max,
    series,
    ai: series.reduce((s, r) => s + r.ai, 0),
    other: series.reduce((s, r) => s + r.other, 0),
  };
}
