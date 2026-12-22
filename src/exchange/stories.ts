import {
  storyKey,
  validateStories,
  type Stories,
  type StoryId,
} from "../core/stories.ts";
import type { Card } from "../core/cards.ts";
import type { Library } from "../core/library.ts";
type Row = Record<string, any>;
type Book = Library["books"][number];
const tables = [
  "storylines",
  "storylineNodes",
  "storylineRelations",
  "storylineNodeRelations",
  "plotBindings",
] as const;
export function hasStories(doc: Row) {
  return (
    tables.some(
      (k) =>
        doc?.[k] !== undefined && (!Array.isArray(doc[k]) || doc[k].length),
    ) ||
    doc?.timelineEvents?.some(
      (e: Row) => e?.storylineId != null && e.storylineId !== "",
    )
  );
}
export function storyChapters(s: Stories, check: (id: StoryId) => void) {
  for (const line of s.storylines)
    for (const id of [line.firstChapterId, line.revealChapterId])
      if (id != null) check(id);
  for (const node of s.storylineNodes)
    for (const id of node.chapterIds ?? []) check(id);
  for (const binding of s.plotBindings)
    if (binding.chapterId != null) check(binding.chapterId);
}
export function importStories(doc: Row, owner: string) {
  if (!hasStories(doc)) return;
  const graph: Stories = {
    storylines: doc.storylines ?? [],
    storylineNodes: doc.storylineNodes ?? [],
    storylineRelations: doc.storylineRelations ?? [],
    storylineNodeRelations: doc.storylineNodeRelations ?? [],
    plotBindings: doc.plotBindings ?? [],
    timelineLinks: (doc.timelineEvents ?? [])
      .filter((e: Row) => e.storylineId != null && e.storylineId !== "")
      .map((e: Row) => ({ eventId: e.id, storylineId: e.storylineId })),
  };
  validateStories(graph, owner);
  const ids = (list: Row[] = []) =>
    new Set(
      list.filter((r) => String(r.bookId) === owner).map((r) => String(r.id)),
    );
  const actors = ids(doc.characters),
    settings = ids(doc.worldSettings),
    events = ids(doc.timelineEvents);
  function check(keys: Set<string>, list: StoryId[] = []) {
    if (list.some((id) => !keys.has(String(id))))
      throw Error("故事线关联的角色、设定或时间节点不属于本书");
  }
  for (const l of graph.storylines) check(actors, l.keyCharacterIds);
  for (const n of graph.storylineNodes) {
    check(actors, n.characterIds);
    check(settings, n.settingIds);
  }
  for (const b of graph.plotBindings)
    if (b.timelineEventId != null) check(events, [b.timelineEventId]);
  // A portable book keeps the unmodified transfer for subsequent edits.
  return JSON.parse(JSON.stringify(graph)) as Stories;
}
type IdMap = Map<string, StoryId>;
function put(map: IdMap, key: string, id: StoryId) {
  if (!key) return;
  if (map.has(key)) throw Error("故事线关联编号重复，请核对本书资料");
  map.set(key, id);
}
export function storyTargets(book: Book, chapterIds: StoryId[]) {
  if (!book.stories) return;
  const graph = book.stories;
  validateStories(graph);
  const original = (book as Book & { legacy?: Row }).legacy?.book?.id;
  for (const k of tables)
    for (const row of graph[k])
      if (row.bookId != null && String(row.bookId) !== String(original))
        throw Error("故事线原始作品归属不符");
  const chapters: IdMap = new Map();
  book.chapters.forEach((c, i) => put(chapters, storyKey(c), chapterIds[i]));
  return { graph, chapters, cards: book.cards };
}
export type StoryTargets = ReturnType<typeof storyTargets>;
function relocate(ids: IdMap, id: StoryId) {
  const value = ids.get(String(id));
  if (value == null) throw Error("故事线关联对象缺失，请先恢复或解除绑定");
  return String(value) === String(id) ? id : String(value);
}
export function saveStories(
  doc: Row,
  bookId: string,
  output: Card[],
  { graph, chapters, cards }: NonNullable<StoryTargets>,
  original: boolean,
  allocate: () => number,
) {
  // Project the final reference directory after the writers have assigned IDs.
  // Use the sorted directory contract, never names, to handle duplicate titles.
  const targets = (kind: Card["kind"]) => {
    const map: IdMap = new Map();
    const rows = output.filter((c) => c.kind === kind);
    cards
      .filter((c) => c.kind === kind)
      .forEach((c, i) => {
        const id = rows[i]?.referenceId;
        if (id === undefined) throw Error("故事线关联的资料条目不完整");
        put(map, storyKey(c), id);
      });
    return map;
  };
  const actors = targets("角色"),
    settings = targets("设定"),
    events = targets("时间线");
  const lines: IdMap = new Map(),
    nodes: IdMap = new Map();
  let changed = false;
  for (const key of tables) {
    const old: Row[] = doc[key] ?? [];
    if (!old.length && !graph[key].length) continue;
    const known = new Map(old.map((r) => [r.id, r]));
    const result: Row[] = graph[key].map((row) => {
      const item: Row = { ...row };
      if (
        !original ||
        !known.has(row.id) ||
        (known.get(row.id)?.bookId != null && row.bookId === undefined)
      ) {
        item.id = allocate();
        item.userId = "guest";
        item.bookId = bookId;
      } else if (row.bookId != null && String(row.bookId) !== bookId)
        throw Error("故事线记录不属于当前作品");
      if (key === "storylines") put(lines, String(row.id), item.id);
      if (key === "storylineNodes") put(nodes, String(row.id), item.id);
      const one = (k: string, map: IdMap) => {
        if (item[k] != null && item[k] !== "") item[k] = relocate(map, item[k]);
      };
      const many = (k: string, map: IdMap) => {
        if (item[k]) item[k] = item[k].map((id: StoryId) => relocate(map, id));
      };
      switch (key) {
        case "storylines":
          one("firstChapterId", chapters);
          one("revealChapterId", chapters);
          many("keyCharacterIds", actors);
          break;
        case "storylineNodes":
          one("storylineId", lines);
          many("chapterIds", chapters);
          many("characterIds", actors);
          many("settingIds", settings);
          break;
        case "storylineRelations":
          one("fromStorylineId", lines);
          one("toStorylineId", lines);
          break;
        case "storylineNodeRelations":
          one("fromNodeId", nodes);
          one("toNodeId", nodes);
          break;
        case "plotBindings":
          one("storylineNodeId", nodes);
          one("timelineEventId", events);
          one("chapterId", chapters);
          break;
      }
      return item;
    });
    // Forward references need the complete node ID map.
    if (key === "storylineNodes")
      for (const node of result)
        for (const k of ["predecessorNodeIds", "successorNodeIds"])
          if (node[k])
            node[k] = node[k].map((id: StoryId) => relocate(nodes, id));
    if (JSON.stringify(old) !== JSON.stringify(result)) {
      doc[key] = result;
      changed = true;
    }
  }
  const links = new Map(
    graph.timelineLinks.map((l) => [
      String(relocate(events, l.eventId)),
      relocate(lines, l.storylineId),
    ]),
  );
  for (const row of doc.timelineEvents ?? []) {
    const id = links.get(String(row.id));
    if (id == null && (row.storylineId == null || row.storylineId === ""))
      continue;
    if (id !== row.storylineId) {
      row.storylineId = id ?? null;
      changed = true;
    }
  }
  importStories(doc, bookId);
  return changed;
}
