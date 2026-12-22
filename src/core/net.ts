import type { WordCountMode } from "./wordCount.ts";
type Values = Record<string, number>;
type Counts = {
  days: Values;
  aiDays?: Values;
  keyDays?: Values;
  pasteDays?: Values;
  deductions?: Values;
};
export type TextStats = Counts & { incomplete?: Record<string, true> };
type Draft = Counts & { textStats?: TextStats };
type Book = { chapters: Draft[] };
export type ImportedStats = Record<
  string,
  { manual: number; ai: number; textManual?: number; textAi?: number }
>;
export function validStat(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}
const validDay = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
function object(v: unknown) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function validateImportedStats(stats?: ImportedStats) {
  if (stats === undefined) return;
  if (
    !object(stats) ||
    Object.entries(stats).some(
      ([d, n]) =>
        !validDay(d) ||
        !object(n) ||
        !validStat(n.ai) ||
        !validStat(n.manual) ||
        (n.textManual !== undefined && !validStat(n.textManual)) ||
        (n.textAi !== undefined && !validStat(n.textAi)),
    )
  )
    throw Error("原码字统计异常");
}
export function validateTextStats(c: Draft) {
  const t = c.textStats;
  if (t === undefined) return;
  if (!object(t) || !object(t.days)) throw Error("不含标点统计异常");
  for (const values of [
    t.days,
    t.aiDays,
    t.pasteDays,
    t.keyDays,
    t.deductions,
    t.incomplete,
  ]) {
    if (values === undefined) continue;
    if (
      !object(values) ||
      Object.entries(values).some(
        ([day, n]) =>
          !validDay(day) ||
          !Object.hasOwn(c.days, day) ||
          !Object.hasOwn(t.days, day) ||
          (values === t.incomplete ? n !== true : !validStat(n)),
      )
    )
      throw Error("不含标点统计记录异常");
  }
  for (const [day, n] of Object.entries(t.days)) {
    const manual = n - (t.aiDays?.[day] ?? 0);
    if (
      (t.deductions?.[day] ?? 0) > manual ||
      (t.keyDays?.[day] ?? 0) + (t.pasteDays?.[day] ?? 0) > manual
    )
      throw Error("不含标点统计来源异常");
  }
}
export function credited(chapter: Counts, day: string) {
  return (chapter.days[day] ?? 0) - (chapter.deductions?.[day] ?? 0);
}
export function recordWords(
  c: Draft,
  day: string,
  delta: number,
  textDelta: number,
  ai: boolean,
  source?: "key" | "paste",
) {
  c.days ??= {};
  const text = (c.textStats ??= { days: {} });
  if (Object.hasOwn(c.days, day) && !Object.hasOwn(text.days, day))
    (text.incomplete ??= {})[day] = true;
  function add(target: Counts, n: number) {
    const added = Math.max(0, n);
    target.days[day] = (target.days[day] ?? 0) + added;
    if (!ai && (!source || !added)) return;
    const counts = ai
      ? (target.aiDays ??= {})
      : source === "key"
        ? (target.keyDays ??= {})
        : (target.pasteDays ??= {});
    counts[day] = (counts[day] ?? 0) + added;
  }
  add(c, delta);
  add(text, textDelta);
}

// Only edits in this open book session can offset each other. The durable ledger
// stores deductions, never a mutable allowance that a later session can spend.
export function createLedger() {
  let current: Book | undefined,
    day = "";
  const balances = {
    all: new Map<Draft, number>(),
    text: new Map<Draft, number>(),
  };
  function reset() {
    current = undefined;
    balances.all.clear();
    balances.text.clear();
  }
  function apply(
    owner: Book,
    chapter: Draft,
    key: string,
    delta: number,
    mode: WordCountMode,
  ) {
    const credits = balances[mode];
    if (delta > 0) {
      credits.set(chapter, (credits.get(chapter) ?? 0) + delta);
      return;
    }
    if (!delta) return;
    let left = -delta;
    for (const c of new Set([chapter, ...credits.keys()])) {
      const available = credits.get(c) ?? 0;
      const target = mode === "all" ? c : c.textStats;
      if (!target || !available || !owner.chapters.includes(c)) continue;
      const debit = Math.min(left, available, credited(target, key));
      const offsets = (target.deductions ??= {});
      offsets[key] = (offsets[key] ?? 0) + debit;
      credits.set(c, available - debit);
      left -= debit;
      if (!left) break;
    }
  }
  function record(
    owner: Book,
    chapter: Draft,
    key: string,
    delta: number,
    textDelta = 0,
  ) {
    if (current !== owner || day !== key) {
      reset();
      current = owner;
      day = key;
    }
    apply(owner, chapter, key, delta, "all");
    apply(owner, chapter, key, textDelta, "text");
  }
  function total(owner: Book, mode: WordCountMode = "all") {
    if (current !== owner) return 0;
    return owner.chapters.reduce(
      (sum, chapter) => sum + (balances[mode].get(chapter) ?? 0),
      0,
    );
  }
  return { reset, record, total };
}
