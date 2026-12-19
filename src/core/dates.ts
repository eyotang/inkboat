export function calendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    day <=
    [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  );
}

export function eventDate(title: string) {
  const m = title
    .trim()
    .match(
      /^(\d{4})(?:年(\d{1,2})月(\d{1,2})日|([./-])(\d{1,2})\4(\d{1,2})(?!\d))/u,
    );
  if (!m) return "";
  const key = [
    m[1],
    (m[2] ?? m[5]).padStart(2, "0"),
    (m[3] ?? m[6]).padStart(2, "0"),
  ].join("-");
  return calendarDate(key) ? key : "";
}
export const eventFields = {
  timeLabel: "时间标签",
  timePoint: "时间点",
  location: "地点",
  cause: "起因",
  effect: "结果",
  note: "备注",
};
export type EventFields = Partial<Record<keyof typeof eventFields, string>>;
type EventCard = { title: string; event?: EventFields };
export function dateOf(c: EventCard) {
  return (
    eventDate(c.event?.timePoint ?? "") ||
    eventDate(c.event?.timeLabel ?? "") ||
    eventDate(c.title)
  );
}
export function compareEvents(a: EventCard, b: EventCard) {
  const left = dateOf(a),
    right = dateOf(b);
  if (!left && !right) return a.title.localeCompare(b.title);
  if (!left || !right) return left ? -1 : 1;
  return left.localeCompare(right);
}
