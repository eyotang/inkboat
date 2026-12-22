type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] =>
  Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? x : {})) : [];
function clip(x: unknown, n = 40) {
  return typeof x === "string"
    ? Array.from(x.slice(0, n * 2))
        .slice(0, n)
        .join("")
    : "";
}
// Mirror chapter_digest for the fields shown by the results reader.
export function resultDetails(data: Row) {
  const threads = rows(data.threads);
  const lines = (action: string) =>
    threads
      .filter((t) => t.action === action)
      .map((t) => clip(t.text))
      .filter(Boolean);
  return {
    events: rows(data.events)
      .slice(0, 6)
      .map((e) => clip(e.summary, 60))
      .filter(Boolean),
    hooks: rows(data.hooks)
      .map((h) => clip(h.text))
      .filter(Boolean),
    payoffs: rows(data.payoffs)
      .map((p) => clip(p.quote) || clip(p.type))
      .filter(Boolean),
    planted: lines("plant"),
    paid: lines("payoff"),
  };
}
export type ResultDetails = ReturnType<typeof resultDetails>;
export function validDetails(d: ResultDetails) {
  return (
    !!d &&
    ["events", "hooks", "payoffs", "planted", "paid"].every((k) => {
      const a = d[k as keyof ResultDetails];
      return (
        Array.isArray(a) &&
        (k !== "events" || a.length <= 6) &&
        a.every(
          (t) =>
            typeof t === "string" &&
            Array.from(t).length <= (k === "events" ? 60 : 40),
        )
      );
    })
  );
}
export function readDetails(card: {
  document?: string;
  details?: ResultDetails;
}) {
  if (card.document) {
    try {
      const raw = JSON.parse(card.document);
      if (raw && typeof raw === "object" && !Array.isArray(raw))
        return resultDetails(raw);
    } catch {
      /* Retain readable summaries from older libraries. */
    }
  }
  return card.details;
}
export function reportLines(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [value] : [];
  if (value && typeof value === "object")
    return Object.values(value).flatMap(reportLines);
  return [];
}
