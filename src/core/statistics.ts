import type { Library } from "./library.ts";

export function reportBook(
  data: Library,
  book: Library["books"][number] | undefined,
) {
  return book && data.books.includes(book)
    ? { ...data, books: [book], index: 0 }
    : data;
}

export function dateMark(date: Date) {
  return [date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("/");
}

export function trendDates(today: Date, range: number) {
  return Array.from({ length: range }, (_, i) =>
    dateMark(
      new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + 1 - range + i,
      ),
    ),
  );
}

export function sameMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function dailyAverage(total: number, month: Date, today: Date) {
  const elapsed = sameMonth(month, today)
    ? today.getDate()
    : new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return Math.round(total / elapsed);
}

export function progressPercent(value: number, target: number) {
  return target > 0
    ? Math.max(0, Math.min(100, Math.round((value * 100) / target)))
    : 0;
}

export function chartStep(max: number) {
  const base = Math.pow(
    10,
    Math.max(0, Math.floor(Math.log10(Math.max(1, max / 4)))),
  );
  return Math.ceil(max / 4 / base) * base || 1;
}
