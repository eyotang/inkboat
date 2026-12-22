import { ordinal } from "../core/chapterNumber.ts";
import { countWords } from "../core/wordCount.ts";
import { parseBookJson, summarizeBookReference } from "./bookTransfer.ts";
type Row = Record<string, any>;
type Chapter = {
  id: string;
  volumeId: string;
  volume: string;
  title: string;
  textContent: string;
  contentJson: Row | null;
  time: number;
  order: number;
  volumeOrder: number;
};
type Source = {
  id: string;
  title: string;
  time: number;
  reference?: Row;
  referenceAt: number;
  items: Map<string, Chapter>;
};
type Scan = {
  directory: string;
  files: { path: string; content: string }[];
  warnings: string[];
};
function titleOrder(x: string, y: string) {
  const heading = (title: string) => {
    const match = /^第([零一二三四五六七八九十百千万两\d]+)[卷部篇章节回]/.exec(
      title,
    );
    return match ? ordinal(match[1]) : null;
  };
  const a = heading(x),
    b = heading(y);
  return a !== null && b !== null
    ? a - b
    : x.localeCompare(y, "zh-CN", { numeric: true });
}
function position(n: unknown) {
  return Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : 0;
}
function order(x: number, y: number) {
  return x && y ? x - y : 0;
}
function prepare(source: Source) {
  const { id, title, time, reference } = source;
  const chapters = [...source.items.values()];
  const latest = new Map<string, Chapter>();
  for (const ch of chapters) {
    const last = latest.get(ch.volumeId);
    if (!last || last.time < ch.time) latest.set(ch.volumeId, ch);
  }
  for (const ch of chapters) {
    const current = latest.get(ch.volumeId)!;
    ch.volume = current.volume;
    ch.volumeOrder = current.volumeOrder;
  }
  chapters.sort(
    (a, b) =>
      order(a.volumeOrder, b.volumeOrder) ||
      titleOrder(a.volume, b.volume) ||
      a.volumeId.localeCompare(b.volumeId) ||
      order(a.order, b.order) ||
      titleOrder(a.title, b.title) ||
      a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
  return {
    id,
    title,
    time,
    reference,
    chapters,
    words: chapters.reduce((sum, c) => sum + countWords(c.textContent), 0),
    summary: summarizeBookReference(reference),
  };
}
export function previewFolder(scan: Scan) {
  const warnings = scan.warnings.slice(),
    sources = new Map<string, Source>();
  for (const { path, content } of scan.files) {
    const parts = path.replace(/\\/g, "/").split("/").reverse();
    const [name, parent = "", volume = "", book = ""] = parts;
    const stamp = name.match(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/);
    const date = stamp
      ? new Date(
          +stamp[1],
          +stamp[2] - 1,
          +stamp[3],
          +stamp[4],
          +stamp[5],
          +stamp[6],
        ).getTime()
      : 0;
    const key = (s: string) => s.match(/_(-?\d+)$/)?.[1];
    const label = (s: string, id: string) =>
      s.endsWith("_" + id)
        ? s.slice(0, -id.length - 1)
        : s.replace(/_-?\d+$/, "");
    try {
      const txt = name.endsWith(".txt");
      const row: Row = txt
        ? {
            bookId: key(book),
            chapterId: key(parent),
            volumeId: key(volume),
            textContent: content,
          }
        : JSON.parse(content);
      const ref = row.version === 1 && row.reference;
      if (
        row.bookId == null ||
        (!ref &&
          (row.volumeId == null ||
            row.chapterId == null ||
            typeof row.textContent !== "string" ||
            (!txt && typeof row.title !== "string")))
      )
        throw Error();
      const id = String(row.bookId);
      const time =
        (ref ? Date.parse(row.exportedAt) : Number(row.backupAt)) || date;
      const title =
        (ref ? String(row.bookTitle || label(volume, id)) : label(book, id)) ||
        "未命名作品";
      let source = sources.get(id);
      if (!source) {
        source = { id, title, time, referenceAt: 0, items: new Map() };
        sources.set(id, source);
      }
      if (time >= source.time) {
        source.title = title;
        source.time = time;
      }
      if (ref) {
        if (time >= source.referenceAt) {
          source.reference = ref;
          source.referenceAt = time;
        }
        continue;
      }
      const cid = String(row.chapterId),
        vid = String(row.volumeId);
      const doc = row.contentJson?.type === "doc" ? row.contentJson : null;
      if (txt) warnings.push(path + "：使用 TXT 恢复正文，原排版无法恢复");
      else if (row.contentJson && !doc)
        warnings.push(path + "：排版数据无效，仅恢复正文");
      const old = source.items.get(cid);
      if (!old || time > old.time || (time === old.time && doc))
        source.items.set(cid, {
          id: cid,
          volumeId: vid,
          volume: label(volume, vid) || "默认分卷",
          time,
          title: txt ? label(parent, cid) : row.title,
          textContent: row.textContent,
          contentJson: doc,
          order: position(row.orderNo),
          volumeOrder: position(row.volumeOrderNo),
        });
    } catch {
      warnings.push("跳过 " + path + "：缺少作品、分卷、章节标识或正文");
    }
  }
  const books = [...sources.values()]
    .map(prepare)
    .sort((a, b) => titleOrder(a.title, b.title));
  if (books.some((b) => b.chapters.some((c) => !c.order)))
    warnings.push("部分旧备份没有章节顺序，已按标题章号排列，请核对目录。");
  return { directory: scan.directory, books, warnings };
}
export type FolderBook = ReturnType<typeof prepare>;
export function recoveredBook(source: FolderBook) {
  const bookId = source.id,
    volumes = new Map<
      string,
      { id: string; bookId: string; title: string; sortNo: number }
    >();
  const counts = new Map<string, number>();
  const chapters = source.chapters.map(
    ({ volumeId, volume, id, title, textContent, contentJson }) => {
      if (!volumes.has(volumeId))
        volumes.set(volumeId, {
          id: volumeId,
          bookId,
          title: volume,
          sortNo: volumes.size + 1,
        });
      const sortNo = (counts.get(volumeId) || 0) + 1;
      counts.set(volumeId, sortNo);
      return { id, volumeId, bookId, sortNo, title, textContent, contentJson };
    },
  );
  return parseBookJson(
    JSON.stringify({
      version: 1,
      book: { id: bookId, title: source.title + "（恢复）" },
      volumes: [...volumes.values()],
      chapters,
      reference: linkedReference(source),
    }),
  ).book;
}

// A chapter or an entity can have disappeared between independent snapshots.
// Keep source identities local to each portable book and sever missing links.
function linkedReference({ reference, id, chapters }: FolderBook) {
  if (!reference) return;
  const ref: Row = JSON.parse(JSON.stringify(reference));
  const keys = new Map<string, Set<string>>([
    ["chapters", new Set(chapters.map((c) => c.id))],
  ]);
  for (const [name, rows] of Object.entries(ref)) {
    if (!Array.isArray(rows)) continue;
    keys.set(name, new Set(rows.map((r) => String(r.id))));
    if (name !== "commonWords") for (const row of rows) row.bookId ??= id;
  }
  const has = (table: string, value: unknown) =>
    value != null && keys.get(table)?.has(String(value));
  function link(
    table: string,
    target: string,
    fields: string[],
    fallback: string | null = null,
  ) {
    for (const row of ref[table] ?? [])
      for (const key of fields) {
        const value = row[key];
        if (Array.isArray(value))
          row[key] = value.filter((v) => has(target, v));
        else if (value != null && !has(target, value)) row[key] = fallback;
      }
  }
  link("outlineNodes", "outlineNodes", ["parentId"], "0");
  link("characters", "characterGroups", ["groupId"]);
  link("worldSettings", "worldSettingGroups", ["groupId"]);
  link("worldSettings", "chapters", ["relatedChapterIds"]);
  link("storylines", "chapters", ["firstChapterId", "revealChapterId"]);
  link("storylines", "characters", ["keyCharacterIds"]);
  for (const table of ["timelineEvents", "storylineNodes"]) {
    link(table, "characters", ["characterIds"]);
    link(table, "worldSettings", ["settingIds"]);
    link(
      table,
      "storylines",
      ["storylineId"],
      table === "timelineEvents" ? null : "",
    );
  }
  link("timelineEvents", "chapters", ["chapterId"]);
  link("timelineEvents", "timelineEvents", ["relatedEventIds"]);
  link("storylineNodes", "chapters", ["chapterIds"]);
  link("storylineNodes", "storylineNodes", [
    "predecessorNodeIds",
    "successorNodeIds",
  ]);
  link("plotBindings", "chapters", ["chapterId"]);
  link("plotBindings", "storylineNodes", ["storylineNodeId"]);
  link("plotBindings", "timelineEvents", ["timelineEventId"]);
  if (ref.plotBindings)
    ref.plotBindings = ref.plotBindings.filter(
      (r: Row) => r.storylineNodeId != null || r.timelineEventId != null,
    );
  for (const [table, target, from, to] of [
    ["characterRelations", "characters", "fromId", "toId"],
    ["storylineRelations", "storylines", "fromStorylineId", "toStorylineId"],
    ["storylineNodeRelations", "storylineNodes", "fromNodeId", "toNodeId"],
  ])
    if (ref[table])
      ref[table] = ref[table].filter(
        (r: Row) => has(target, r[from]) && has(target, r[to]),
      );
  if (ref.characterCanvasPositions)
    for (const key of Object.keys(ref.characterCanvasPositions))
      if (!has("characters", key)) delete ref.characterCanvasPositions[key];
  return ref;
}
