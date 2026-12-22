import { rankCover } from "../core/rankCover.ts";
import { publicLink, qidianBookHost } from "../core/rankBook.ts";
import { heat, rankBookId, type RankingRow } from "../core/charts.ts";
import { rankingBoards } from "../core/rankingCatalog.ts";
import { readHistory, type Sample } from "../core/rankHistory.ts";

export const rankFile = "idb/rank.json";
type Files = Record<string, Uint8Array>;
type Row = Record<string, any>;
type Entry = { key: string; value: Row };
type Board = (typeof rankingBoards)[number];
type Snapshot = Sample & { easyRank?: Row };
export type RankSettings = {
  mode: "off" | "manual" | "auto";
  [key: string]: unknown;
};
export type RankBundle = {
  histories: Map<number, Snapshot[]>;
  settings?: RankSettings;
  skipped: number;
  count: number;
};
const schema = { db: "ew-local-rank", store: "kv", keyPath: null };
const byId = new Map(rankingBoards.map((b) => [b.id, b]));
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const keyFor = (id: number, day: string) => "snap:" + id + ":" + day;
function project(board: Board, doc: Row): Snapshot {
  const rows: RankingRow[] = doc.items.map((r: Row) => {
    const title = str(r.bookTitle),
      author = str(r.authorName);
    const category = str(r.categoryName),
      sub = str(r.categorySubName);
    const metric = str(r.metricText) || str(r.readingText);
    const value = r.metricValue ?? r.readingCount;
    if (!Number.isSafeInteger(r.rankNo) || r.rankNo < 1)
      throw Error("名次无效");
    const bookId = rankBookId(r.bookId, r.bookUrl);
    return {
      id: bookId || title,
      coverUrl: rankCover(board.platform, r.coverUrl),
      bookHost:
        board.platform === "qidian"
          ? qidianBookHost(str(r.bookUrl), bookId)
          : undefined,
      ...(!bookId ? { missingBookId: true } : {}),
      title,
      author,
      category:
        sub ||
        category ||
        str(r.categoryMainName) ||
        (board.category === "*" ? "未分类" : board.category),
      sourceCategory: category,
      mainCategory: str(r.categoryMainName),
      subCategory: sub,
      primary: str(r.categoryMainName) || (sub ? category : "") || undefined,
      value: Number.isFinite(value) && value > 0 ? String(value) : metric,
      metricText: metric,
      sourceRank: r.rankNo,
      rankChange: r.rankChangeDelta ?? r.rankChange ?? 0,
      intro: str(r.intro),
      status: str(r.statusText),
      updated: str(r.lastUpdateTimeText),
      chapter: str(r.lastChapterTitle),
    };
  });
  const sample = { day: doc.statDate, fetchedAt: doc.fetchedAt, rows };
  readHistory(JSON.stringify([sample]));
  // Keep original URLs, cutoff text and other upstream fields out of display logic.
  return { ...sample, easyRank: doc };
}
function entries(files: Files): Entry[] | undefined {
  if (!files[rankFile]) return;
  const t = JSON.parse(new TextDecoder().decode(files[rankFile]));
  if (
    t.db === schema.db &&
    t.store === schema.store &&
    t.keyPath == null &&
    Array.isArray(t.records)
  )
    return t.records;
}
export function readRanks(files: Files): RankBundle | undefined {
  const records = entries(files);
  if (!records) return;
  const result: RankBundle = {
    histories: new Map(),
    count: 0,
    skipped: 0,
  };
  const seen = new Set<string>();
  for (const { key, value: v } of records) {
    if (seen.has(key)) throw Error("榜单记录键重复");
    seen.add(key);
    if (key === "settings" && ["manual", "off", "auto"].includes(v?.mode)) {
      result.settings = v as RankSettings;
      continue;
    }
    const board = byId.get(v?.sourceId);
    if (!board || key !== keyFor(board.id, v.statDate)) {
      result.skipped++;
      continue;
    }
    try {
      const sample = project(board, v);
      const list = result.histories.get(board.id) ?? [];
      list.push(sample);
      result.histories.set(board.id, list);
    } catch {
      result.skipped++;
    }
  }
  for (const list of result.histories.values()) {
    list.sort((a, b) => b.day.localeCompare(a.day));
    result.count += list.length;
  }
  return result;
}
function nativeDoc(board: Board, s: Snapshot) {
  if (s.easyRank?.sourceId === board.id && s.easyRank.statDate === s.day) {
    try {
      const original = project(board, s.easyRank);
      if (
        original.fetchedAt === s.fetchedAt &&
        JSON.stringify(original.rows) === JSON.stringify(s.rows)
      )
        return s.easyRank;
    } catch {}
  }
  const fan = board.platform === "fanqie";
  return {
    sourceId: board.id,
    statDate: s.day,
    fetchedAt: s.fetchedAt ?? 0,
    items: s.rows.map((r, i) => {
      const n = heat(r.value) ?? 0;
      const url = r.missingBookId
        ? ""
        : (publicLink(board, r.id, r.bookHost) ?? "");
      return {
        rankNo: r.sourceRank ?? i + 1,
        rankChange: r.rankChange ?? 0,
        bookId: r.missingBookId ? "" : r.id,
        bookUrl: url,
        coverUrl: rankCover(board.platform, r.coverUrl) ?? null,
        bookTitle: r.title,
        authorName: r.author,
        categoryName: r.sourceCategory ?? (r.primary || r.category),
        categorySubName: r.subCategory ?? (r.primary ? r.category : null),
        categoryMainName: r.mainCategory ?? (r.primary || null),
        metricText: r.metricText ?? r.value,
        metricValue: n,
        readingText: fan ? (r.metricText ?? r.value) : null,
        readingCount: fan ? n : 0,
        intro: r.intro,
        statusText: r.status,
        lastChapterTitle: r.chapter,
        lastUpdateTimeText: r.updated,
      };
    }),
  };
}
export function writeRanks(files: Files, bundle: RankBundle, first = true) {
  const previous = entries(files);
  if (files[rankFile] && !previous) return;
  const rows = new Map<string, Entry>();
  // Retain unknown sources and unsupported rows in the source archive.
  for (const row of previous ?? []) {
    const b = byId.get(row.value?.sourceId);
    if (
      row.key === "settings" &&
      ["off", "manual", "auto"].includes(row.value?.mode)
    )
      continue;
    if (b && row.key === keyFor(b.id, row.value.statDate)) {
      try {
        project(b, row.value);
        continue;
      } catch {}
    }
    rows.set(row.key, row);
  }
  if (first) {
    if (bundle.settings)
      rows.set("settings", { key: "settings", value: bundle.settings });
    for (const [id, list] of bundle.histories) {
      const board = byId.get(id);
      if (!board) throw Error("未识别的榜单来源");
      for (const s of list) {
        const key = keyFor(id, s.day);
        rows.set(key, { key, value: nativeDoc(board, s) });
      }
    }
  }
  if (!rows.size && !first) {
    delete files[rankFile];
    return;
  }
  if (first || rows.size || previous)
    files[rankFile] = new TextEncoder().encode(
      JSON.stringify({ ...schema, records: [...rows.values()] }),
    );
}
