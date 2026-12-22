import type { Card } from "../core/cards.ts";
import { validWorld } from "../core/world.ts";
type Row = Record<string, any>;
const order = (a: Row, b: Row) =>
  (a.sortNo ?? 0) - (b.sortNo ?? 0) || a.id - b.id;
function scoped(doc: Row, id: string) {
  const groups: Row[] = doc.worldSettingGroups ?? [],
    rows: Row[] = doc.worldSettings ?? [];
  if (!Array.isArray(groups) || !Array.isArray(rows))
    throw Error("设定归属异常");
  const names = new Map<string, string>();
  for (const g of groups) {
    if (
      !g ||
      String(g.bookId) !== id ||
      !Number.isSafeInteger(g.id) ||
      names.has(String(g.id)) ||
      typeof g.title !== "string"
    )
      throw Error("设定归属或分组异常");
    names.set(String(g.id), g.title);
  }
  const ids = new Set<number>();
  for (const row of rows) {
    if (!row || !Number.isSafeInteger(row.id) || ids.has(row.id))
      throw Error("设定归属或编号异常");
    ids.add(row.id);
    if (row.bookId === undefined) continue; // Preserve unscoped legacy entries as opaque data.
    if (
      String(row.bookId) !== id ||
      typeof row.name !== "string" ||
      (row.groupId != null && !names.has(String(row.groupId))) ||
      (row.detail !== undefined && typeof row.detail !== "string") ||
      !validWorld({ type: row.type ?? 5 }) ||
      (row.inkboatRemoved !== undefined &&
        typeof row.inkboatRemoved !== "boolean")
    )
      throw Error("设定归属或内容异常");
  }
  return { names, rows, groups };
}
export function readWorld(doc: Row, id: string): Card[] {
  const { names, rows } = scoped(doc, id);
  return rows
    .filter((r) => r.bookId !== undefined)
    .sort(order)
    .map((row) => ({
      kind: "设定",
      title: row.name,
      content: row.detail ?? "",
      removed: row.inkboatRemoved === true,
      referenceId: row.id,
      world: { type: row.type ?? 5, group: names.get(String(row.groupId)) },
    }));
}
export function writeWorld(
  doc: Row,
  bookId: string,
  cards: Card[],
  original: boolean,
  allocate: () => number,
) {
  const list = cards.filter((c) => c.kind === "设定");
  const { rows, groups, names } = scoped(doc, bookId);
  if (!list.length) return false;
  const old = rows.filter((r) => r.bookId !== undefined);
  const used = new Set<number>(),
    ordered: Row[] = [];
  let changed = false;
  for (const card of list) {
    let row: Row;
    if (original && card.referenceId !== undefined) {
      const item = old.find((r) => r.id === card.referenceId);
      if (!item || used.has(item.id)) throw Error("设定归属或编号冲突");
      used.add(item.id);
      row = item;
    } else {
      row = {
        bookId,
        id: allocate(),
        sortNo: rows.length + 1,
        type: 5,
        relatedChapterIds: [],
      };
      rows.push(row);
      changed = true;
    }
    const before = JSON.stringify(row);
    ordered.push(row);
    row.name = card.title;
    if (card.content || row.detail !== undefined) row.detail = card.content;
    if (card.removed) row.inkboatRemoved = true;
    else delete row.inkboatRemoved;
    if (card.world) {
      if (card.world.type !== (row.type ?? 5)) row.type = card.world.type;
      const group = card.world.group?.trim() ?? "";
      const selected=groups.find(g=>String(g.id)===card.material?.groupId&&g.title.trim()===group);
      if(selected&&String(row.groupId)!==String(selected.id))row.groupId=selected.id;
      if ((names.get(String(row.groupId))?.trim() ?? "") !== group) {
        const matches = groups.filter((g) => g.title.trim() === group);
        if (matches.length > 1) throw Error("设定归属存在同名分组");
        if (!group) row.groupId = null;
        else if (matches.length) row.groupId = matches[0].id;
        else {
          row.groupId = allocate();
          groups.push({
            id: row.groupId,
            bookId,
            title: group,
            sortNo: groups.length + 1,
          });
          doc.worldSettingGroups = groups;
        }
      }
    }
    if (JSON.stringify(row) !== before) changed = true;
  }
  if (used.size !== old.length)
    throw Error("设定归属不完整，请保留原档并重新导入");
  if (
    ordered
      .slice()
      .sort(order)
      .some((row, i) => row !== ordered[i])
  ) {
    ordered.forEach((row, i) => (row.sortNo = i + 1));
    changed = true;
  }
  if (changed) doc.worldSettings = rows;
  return changed;
}
