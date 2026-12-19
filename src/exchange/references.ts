import { readWorld, writeWorld } from "./world.ts";
import { timelineCards, saveEvents } from "./timeline.ts";
import type { Card } from "../core/cards.ts";
import { readCharacters, saveCharacters } from "./characters.ts";
type Row = Record<string, any>;
function record(table: Row, bookId: string) {
  const matches = table.records.filter((r: Row) => String(r.key) === bookId);
  if (matches.length > 1) throw Error("参考资料重复");
  const value = matches[0]?.value;
  if (value?.version !== 1) {
    if (
      table.db === "ew-local-reference" &&
      (value?.timelineEvents?.length ||
        value?.characters?.length ||
        value?.worldSettings?.length)
    )
      throw Error("参考资料版本不支持");
    return;
  }
  if (
    !["number", "string"].includes(typeof value.bookId) ||
    String(value.bookId) !== bookId ||
    (value.characters !== undefined && !Array.isArray(value.characters))
  )
    throw Error("角色归属异常");
  const groups = new Set<string>();
  for (const g of value.characterGroups ?? []) {
    if (
      !g ||
      !["number", "string"].includes(typeof g.bookId) ||
      String(g.bookId) !== bookId ||
      !Number.isSafeInteger(g.id) ||
      groups.has(String(g.id)) ||
      typeof g.title !== "string"
    )
      throw Error("角色分组归属异常");
    groups.add(String(g.id));
  }
  for (const c of value.characters ?? [])
    if (
      !["number", "string"].includes(typeof c.bookId) ||
      String(c.bookId) !== bookId ||
      (c.groupId != null &&
        (!["number", "string"].includes(typeof c.groupId) ||
          !groups.has(String(c.groupId))))
    )
      throw Error("角色分组不存在");
  return value;
}
export function readReferences(table: Row, bookId: string): Card[] {
  const doc = record(table, bookId);
  if (!doc) return [];
  const actors = readCharacters(doc, bookId);
  return [
    ...actors,
    ...timelineCards(doc, bookId, actors.length),
    ...readWorld(doc, bookId),
  ];
}
export function referenceWriter(table: Row) {
  const ids = new Set<number>();
  for (const { value } of table.records)
    for (const list of Object.values(value ?? {}))
      if (Array.isArray(list))
        for (const row of list) if (row?.id != null) ids.add(Number(row.id));
  let next = 1;
  return (bookId: string, cards: Card[], original: boolean) => {
    const actors = cards.filter((c) => c.kind === "角色");
    if (
      !actors.length &&
      !cards.some((c) => c.kind === "时间线" || c.kind === "设定")
    )
      return false;
    let doc = record(table, bookId);
    if (!doc) {
      if (table.records.some((r: Row) => String(r.key) === bookId))
        throw Error("无法安全更新旧参考资料");
      doc = {
        version: 1,
        bookId,
        characters: [],
        updatedAt: new Date().toISOString(),
      };
      table.records.push({ key: bookId, value: doc });
    }
    const allocate = () => {
      while (ids.has(next)) next++;
      ids.add(next);
      return next++;
    };
    let changed = saveEvents(doc, bookId, cards, original, allocate);
    if (writeWorld(doc, bookId, cards, original, allocate)) changed = true;
    if (
      actors.length &&
      saveCharacters(doc, bookId, actors, original, allocate)
    )
      changed = true;
    if (changed) doc.updatedAt = new Date().toISOString();
    return changed;
  };
}
