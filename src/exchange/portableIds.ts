import type { singleBook } from "./legacy.ts";

type Row = Record<string, any>;
type Id = number | string;
type Index = Map<string, number>;
const entities = [
  "outlineNodes",
  "characterGroups",
  "characters",
  "worldSettingGroups",
  "worldSettings",
  "storylines",
  "timelineEvents",
  "storylineNodes",
  "plotBindings",
] as const;
type Entity = (typeof entities)[number];
const kinds: Partial<Record<string, Entity>> = {
  大纲: "outlineNodes",
  角色: "characters",
  设定: "worldSettings",
  时间线: "timelineEvents",
};

// The reference implementation builds one shared old-ID map for nine reference tables.
// Older editors may have numbered each table separately. Give only the
// overlapping rows fresh IDs and leave unknown payloads untouched.
export function portableIds(output: ReturnType<typeof singleBook>, snapshotIds?:number[]) {
  const doc = output.reference as Row | undefined;
  const chapterIds = new Map<string, number>();
  const reserved = new Set(output.chapters.map((c) => String(c.id)));
  let next = 1;
  for (const [index,chapter] of output.chapters.entries()) {
    const key = String(chapter.id),
      id = Number(key);
    if (snapshotIds) {
      chapter.id = snapshotIds[index];
      chapterIds.set(key, snapshotIds[index]);
      continue;
    }
    // The upstream preview casts chapter IDs to Number, then drops zero.
    if (id !== 0 && Number.isSafeInteger(id) && String(id) === key) continue;
    while (reserved.has(String(next))) next++;
    chapterIds.set(key, next);
    chapter.id = next++;
  }
  function map(ids: Index, id: Id) {
    const n = ids.get(String(id));
    return n === undefined ? id : typeof id === "string" ? String(n) : n;
  }
  function fields(row: Row, ids: Index, ...names: string[]) {
    if (!ids.size) return;
    for (const field of names) {
      const v = row[field];
      if (v != null)
        row[field] = Array.isArray(v)
          ? v.map((id) => map(ids, id))
          : map(ids, v);
    }
  }
  const last = output.book.lastChapterId;
  if (last != null)
    output.book.lastChapterId = chapterIds.get(String(last)) ?? last;
  for (const v of output.inkboat.versions)
    v.id = chapterIds.get(String(v.id)) ?? v.id;
  if (!doc) return;
  // Upstream copies words verbatim except for their ID. A legacy owner
  // would therefore point back to the source book on the next export.
  for (const word of doc.commonWords ?? []) delete word.bookId;
  const taken = new Set<string>();
  for (const list of Object.values(doc))
    if (Array.isArray(list))
      for (const row of list) if (row?.id != null) taken.add(String(row.id));
  for (const key of Object.keys(doc.characterCanvasPositions ?? {}))
    taken.add(key);
  const changed = {} as Record<Entity, Index>;
  const seen = new Set<string>();
  for (const key of entities) {
    const ids = (changed[key] = new Map<string, number>());
    const rows: Row[] = doc[key] ?? [];
    for (const row of rows) {
      const old = String(row.id);
      if (!seen.has(old) && old !== "0") {
        seen.add(old);
        continue;
      }
      while (taken.has(String(next))) next++;
      ids.set(old, next);
      row.id = next++;
    }
  }
  for (const row of doc.outlineNodes ?? [])
    if (String(row.parentId) !== "0")
      fields(row, changed.outlineNodes, "parentId");
  for (const row of doc.characters ?? [])
    fields(row, changed.characterGroups, "groupId");
  for (const row of doc.characterRelations ?? [])
    fields(row, changed.characters, "fromId", "toId");
  if (doc.characterCanvasPositions && changed.characters.size)
    doc.characterCanvasPositions = Object.fromEntries(
      Object.entries(doc.characterCanvasPositions).map(([id, p]) => [
        map(changed.characters, id),
        p,
      ]),
    );
  for (const row of doc.worldSettings ?? []) {
    fields(row, changed.worldSettingGroups, "groupId");
    fields(row, chapterIds, "relatedChapterIds");
  }
  for (const row of doc.storylines ?? []) {
    fields(row, changed.characters, "keyCharacterIds");
    fields(row, chapterIds, "firstChapterId", "revealChapterId");
  }
  for (const row of doc.storylineRelations ?? [])
    fields(row, changed.storylines, "fromStorylineId", "toStorylineId");
  function associations(row: Row) {
    fields(row, changed.characters, "characterIds");
    fields(row, changed.worldSettings, "settingIds");
    fields(row, chapterIds, "chapterId", "chapterIds", "relatedChapterIds");
  }
  for (const row of doc.timelineEvents ?? []) {
    associations(row);
    fields(row, changed.storylines, "storylineId");
    fields(row, changed.timelineEvents, "relatedEventIds");
  }
  for (const row of doc.storylineNodes ?? []) {
    associations(row);
    fields(row, changed.storylines, "storylineId");
    fields(
      row,
      changed.storylineNodes,
      "predecessorNodeIds",
      "successorNodeIds",
    );
  }
  for (const row of doc.storylineNodeRelations ?? [])
    fields(row, changed.storylineNodes, "fromNodeId", "toNodeId");
  for (const row of doc.plotBindings ?? []) {
    fields(row, chapterIds, "chapterId");
    fields(row, changed.storylineNodes, "storylineNodeId");
    fields(row, changed.timelineEvents, "timelineEventId");
  }
  // Local cards are a separate extension. Their graph edges use local node
  // numbers; only the pointer to the portable row and material IDs move.
  for (const card of output.inkboat.cards) {
    const kind = kinds[card.kind];
    if (!kind) continue;
    fields(card, changed[kind], "singleBookRow");
    if (card.material) {
      const m = (card.material = { ...card.material });
      associations(m);
      if (kind === "characters") fields(m, changed.characterGroups, "groupId");
      if (kind === "worldSettings")
        fields(m, changed.worldSettingGroups, "groupId");
      if (kind === "outlineNodes" && m.parentId !== "0")
        fields(m, changed.outlineNodes, "parentId");
    }
  }
}
