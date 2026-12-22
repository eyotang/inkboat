import { dailyStats, sumStats } from "../core/calendar.ts";
import type { Library } from "../core/library.ts";
import { validStat, type ImportedStats } from "../core/net.ts";
import type { WordCountMode } from "../core/wordCount.ts";
type Book = Library["books"][number];
type Row = Record<string, any>;
const statsKey = "ew-local-write-stats",
  uiKey = "ew-ui-preferences";
function object(v: unknown): v is Row {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function parse(value: unknown): Row | undefined {
  try {
    const result = JSON.parse(String(value));
    if (object(result)) return result;
  } catch {}
}
function readDay(r: unknown): ImportedStats[string] | undefined {
  if (
    !object(r) ||
    !validStat(r.manual) ||
    !validStat(r.ai) ||
    [r.textManual, r.textAi, r.sessionManual, r.sessionTextManual].some(
      (n) => n !== undefined && !validStat(n),
    )
  )
    return;
  const manual = r.manual + (r.sessionManual ?? 0);
  const textManual =
    r.textManual === undefined
      ? undefined
      : r.textManual + (r.sessionTextManual ?? 0);
  if (
    !validStat(manual) ||
    (textManual !== undefined && !validStat(textManual))
  )
    return;
  return { manual, ai: r.ai, textManual, textAi: r.textAi };
}
export function reservedStatIds(settings: Row) {
  const stats = parse(settings[statsKey]);
  const books = new Set<string>(),
    chapters = new Set<string>();
  function reserve(set: Set<string>, id: string) {
    if (Number.isSafeInteger(Number(id)) && Number(id) !== 0) set.add(id);
  }
  for (const day of Object.values(stats?.days ?? {}))
    if (object(day)) for (const book of Object.keys(day)) reserve(books, book);
  for (const key of ["chapterBase", "chapterTextBase"])
    for (const pair of Object.keys(stats?.[key] ?? {})) {
      const [book, chapter] = pair.split(":");
      reserve(books, book);
      reserve(chapters, chapter);
    }
  return { books, chapters };
}

export function writeStats(settings: Row) {
  const ui = parse(settings[uiKey]),
    raw = parse(settings[statsKey]);
  const mode: WordCountMode | undefined =
    ui?.wordCountMode === "text" || ui?.wordCountMode === "all"
      ? ui.wordCountMode
      : undefined;
  const valid =
    raw?.version === 1 &&
    object(raw.days) &&
    ["chapterBase", "chapterTextBase"].every(
      (k) => raw[k] === undefined || object(raw[k]),
    );
  const stats = valid
    ? raw
    : { version: 1, days: {}, chapterBase: {}, chapterTextBase: {} };
  // A zero target is intentional. Keep it in the ledger even though
  // the original dashboard shows 4,000 for that progress bar.
  const target = (n: unknown) => {
    const value = typeof n === "string" && n.trim() ? Number(n) : n;
    return typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0
      ? value
      : undefined;
  };
  const rawTargets = valid && object(stats.targets) ? stats.targets : undefined;
  const manual = target(rawTargets?.manual),
    ai = target(rawTargets?.ai);
  const otherDaily = manual ?? 4000,
    modelDaily = ai ?? 4000;
  const targets =
    (manual !== undefined || ai !== undefined) &&
    Number.isSafeInteger(otherDaily + modelDaily)
      ? { otherDaily, modelDaily, daily: otherDaily + modelDaily }
      : undefined;
  const original = new Map<string, ImportedStats>();
  if (valid)
    for (const [date, values] of Object.entries(stats.days)) {
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || !object(values)) continue;
      for (const [book, value] of Object.entries(values)) {
        const row = readDay(value);
        if (!row) continue;
        const days = original.get(book) ?? {};
        days[date] = row;
        original.set(book, days);
      }
    }
  function read(book: Book, id: string) {
    const rows = original.get(id);
    if (rows) book.importedStats = rows;
  }
  let edited = false;
  function check(ok: unknown): asserts ok {
    if (!ok) throw Error("原备份码字统计格式异常，已取消写回");
  }
  function save(book: Book, id: string) {
    // Imported days already exist in the source. Add only local net edits,
    // preserving the original unfinished session and opaque extension fields.
    const all = dailyStats([book], "all", !!book.archive);
    if (!all.size) return;
    check(valid || settings[statsKey] === undefined);
    const text = dailyStats([book], "text", !!book.archive);
    for (const [date, row] of all) {
      check(/^\d{4}-\d\d-\d\d$/.test(date));
      const day = (stats.days[date] ??= {});
      check(object(day));
      const prior =
        day[id] === undefined
          ? { manual: 0, ai: 0, textManual: 0, textAi: 0 }
          : day[id];
      check(readDay(prior));
      const next = {
        ...prior,
        manual: prior.manual + row.other!,
        ai: prior.ai + row.ai!,
      };
      const pure = text.get(date)!;
      for (const [field, n] of [
        ["textManual", pure.other],
        ["textAi", pure.ai],
      ] as const) {
        const total = sumStats(prior[field] ?? null, n);
        if (total === null) delete next[field];
        else next[field] = total;
      }
      check(readDay(next));
      day[id] = next;
      edited = true;
    }
  }
  function baseline(
    id: string,
    chapter: number | string,
    counts: { wordCount: number; textWordCount: number },
    bodyChanged: boolean,
  ) {
    // Collect bases even for books that precede the first logged edit.
    // A fresh archive with no edits still omits the ledger. Merely opening
    // an old archive must not rewrite an existing session's chapter bases.
    if (valid && !bodyChanged) return;
    const key = id + ":" + chapter;
    for (const [field, value] of [
      ["chapterBase", counts.wordCount],
      ["chapterTextBase", counts.textWordCount],
    ] as const) {
      const base = (stats[field] ??= {});
      if (base[key] === value) continue;
      if (base[key] !== undefined && !validStat(base[key])) continue;
      base[key] = value;
      if (valid) edited = true;
    }
  }
  function finish(prefs: Library["preferences"], complete = false) {
    let changed = false;
    if (
      (prefs.wordCountMode !== (mode ?? "all") || (complete && !mode)) &&
      (settings[uiKey] === undefined ||
        (ui && (!Object.hasOwn(ui, "wordCountMode") || mode)))
    ) {
      settings[uiKey] = JSON.stringify({
        ...ui,
        wordCountMode: prefs.wordCountMode,
      });
      changed = true;
    }
    const changedTargets =
      prefs.otherDaily !== otherDaily ||
      prefs.modelDaily !== modelDaily ||
      (complete && (manual === undefined || ai === undefined));
    if (changedTargets) {
      check(valid || settings[statsKey] === undefined);
      check(
        stats.targets === undefined ||
          (rawTargets &&
            (rawTargets.manual === undefined || manual !== undefined) &&
            (rawTargets.ai === undefined || ai !== undefined)),
      );
      edited = true;
    }
    if (edited) {
      if (!valid || changedTargets)
        stats.targets = {
          ...rawTargets,
          manual: prefs.otherDaily,
          ai: prefs.modelDaily,
        };
      settings[statsKey] = JSON.stringify(stats);
      changed = true;
    }
    return changed;
  }
  return { read, save, mode, targets, baseline, finish };
}
