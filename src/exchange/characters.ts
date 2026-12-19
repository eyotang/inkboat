import { timelineCards, saveEvents } from "./timeline.ts";
import { descriptions, validProfile, type Profile } from "../core/character.ts";
import type { Card } from "../core/cards.ts";
type Row = Record<string, any>;
const fields = [
  "aliases",
  "age",
  "gender",
  "tags",
  "role",
  ...Object.keys(descriptions),
];
function profile(row: Row): Profile {
  const data = Object.fromEntries(
    fields.filter((k) => row[k] !== undefined).map((k) => [k, row[k]]),
  );
  if (!validProfile(data)) throw Error("角色资料异常");
  return data;
}
function record(table: Row, bookId: string) {
  const matches = table.records.filter((r: Row) => String(r.key) === bookId);
  if (matches.length > 1) throw Error("参考资料重复");
  const value = matches[0]?.value;
  if (value?.version !== 1) {
    if (
      table.db === "ew-local-reference" &&
      (value?.timelineEvents?.length || value?.characters?.length)
    )
      throw Error("参考资料版本不支持");
    return;
  }
  if (
    String(value.bookId) !== bookId ||
    (value.characters !== undefined && !Array.isArray(value.characters))
  )
    throw Error("角色归属异常");
  const groups = new Set<string>();
  for (const g of value.characterGroups ?? []) {
    if (
      !g ||
      String(g.bookId) !== bookId ||
      !Number.isSafeInteger(g.id) ||
      groups.has(String(g.id)) ||
      typeof g.title !== "string"
    )
      throw Error("角色分组归属异常");
    groups.add(String(g.id));
  }
  for (const c of value.characters ?? [])
    if (c.groupId != null && !groups.has(String(c.groupId)))
      throw Error("角色分组不存在");
  return value;
}
const byOrder = (a: Row, b: Row) =>
  (a.sortNo ?? 0) - (b.sortNo ?? 0) || a.id - b.id;
export function readCharacters(table: Row, bookId: string): Card[] {
  const doc = record(table, bookId);
  const rows: Row[] = doc?.characters ?? [];
  const groups: Row[] = doc?.characterGroups ?? [];
  const ids = new Set<number>();
  const cards: Card[] = rows
    .slice()
    .sort(byOrder)
    .map((row, i) => {
      if (
        !row ||
        typeof row.name !== "string" ||
        String(row.bookId) !== bookId ||
        !Number.isSafeInteger(row.id) ||
        ids.has(row.id)
      )
        throw Error("角色编号或归属异常");
      ids.add(row.id);
      if (row.inkboatNote !== undefined && typeof row.inkboatNote !== "string")
        throw Error("角色备注异常");
      if (
        row.inkboatRemoved !== undefined &&
        typeof row.inkboatRemoved !== "boolean"
      )
        throw Error("角色废稿状态异常");
      return {
        kind: "角色",
        title: row.name,
        content: row.inkboatNote ?? "",
        removed: row.inkboatRemoved === true,
        character: {
          ...profile(row),
          group: groups.find(
            (g) => row.groupId != null && String(g.id) === String(row.groupId),
          )?.title,
        },
        referenceId: row.id,
        node: i + 1,
      };
    });
  const lookup = new Map(cards.map((c) => [c.referenceId, c]));
  for (const edge of record(table, bookId)?.characterRelations ?? []) {
    const a = lookup.get(edge.fromId),
      b = lookup.get(edge.toId);
    if (
      !a ||
      !b ||
      String(edge.bookId) !== bookId ||
      typeof edge.label !== "string"
    )
      throw Error("角色关系归属异常");
    (a.links ??= []).push({ to: b.node!, label: edge.label });
    if (edge.inkboatReverseLabel !== undefined) {
      if (typeof edge.inkboatReverseLabel !== "string")
        throw Error("反向角色关系异常");
      (b.links ??= []).push({ to: a.node!, label: edge.inkboatReverseLabel });
    }
  }
  return doc ? [...cards, ...timelineCards(doc, bookId, cards.length)] : cards;
}
export function characterWriter(table: Row) {
  const ids = new Set<number>();
  for (const { value } of table.records)
    for (const list of Object.values(value ?? {}))
      if (Array.isArray(list))
        for (const row of list) if (row?.id != null) ids.add(Number(row.id));
  let next = 1;
  return (bookId: string, cards: Card[], original: boolean) => {
    const actors = cards.filter((c) => c.kind === "角色");
    if (!actors.length && !cards.some((c) => c.kind === "时间线")) return false;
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
    const rows: Row[] = (doc.characters ??= []);
    const order: Row[] = [];
    const seen = new Set<number>();
    let changed = saveEvents(doc, bookId, cards, original, () => {
      while (ids.has(next)) next++;
      ids.add(next);
      return next++;
    });
    for (const card of actors) {
      let row: Row;
      if (original && card.referenceId !== undefined) {
        const prior = rows.find((r) => r.id === card.referenceId);
        if (!prior || String(prior.bookId) !== bookId || seen.has(prior.id))
          throw Error("无法定位原角色");
        row = prior;
        seen.add(row.id);
      } else {
        while (ids.has(next)) next++;
        ids.add(next);
        row = {
          id: next++,
          bookId,
          gender: 2,
          role: 0,
          sortNo: rows.length + 1,
        };
        rows.push(row);
        changed = true;
      }
      order.push(row);
      const before = JSON.stringify(row);
      if (card.removed) row.inkboatRemoved = true;
      else delete row.inkboatRemoved;
      const group = card.character?.group?.trim();
      if (group !== undefined) {
        const groups: Row[] = doc.characterGroups ?? [];
        const prior = groups.find(
          (g) => row.groupId != null && String(g.id) === String(row.groupId),
        );
        if ((prior?.title?.trim() ?? "") !== group) {
          const matches = groups.filter((g) => g.title.trim() === group);
          if (matches.length > 1) throw Error("同名角色分组，请先区分");
          if (!group) row.groupId = null;
          else if (matches.length) row.groupId = matches[0].id;
          else {
            while (ids.has(next)) next++;
            ids.add(next);
            row.groupId = next++;
            (doc.characterGroups ??= []).push({
              id: row.groupId,
              bookId,
              title: group,
              sortNo: groups.length + 1,
            });
          }
        }
      }
      Object.assign(row, profile(card.character ?? {}), { name: card.title });
      if (card.content || row.inkboatNote !== undefined)
        row.inkboatNote = card.content;
      if (JSON.stringify(row) !== before) changed = true;
    }
    if (
      order.length === rows.length &&
      rows
        .slice()
        .sort(byOrder)
        .some((r, i) => r !== order[i])
    ) {
      order.forEach((row, i) => (row.sortNo = i + 1));
      changed = true;
    }
    if (order.length === rows.length) {
      const old: Row[] = doc.characterRelations ?? [];
      const links = projectEdges(actors, order, old, bookId, () => {
        while (ids.has(next)) next++;
        ids.add(next);
        return next++;
      });
      if (
        old.length !== links.length ||
        links.some(
          (e) =>
            !old.some(
              (r) =>
                r.id === e.id &&
                r.fromId === e.fromId &&
                r.toId === e.toId &&
                r.label === e.label &&
                r.inkboatReverseLabel === e.inkboatReverseLabel,
            ),
        )
      ) {
        doc.characterRelations = links;
        changed = true;
      }
    }
    if (changed) doc.updatedAt = new Date().toISOString();
    return changed;
  };
}

// Store one native edge per unordered pair. Preserve the source edge's ID,
// direction and relationship type across reordering, including when both
// directions are present in the editor.
function projectEdges(
  actors: Card[],
  rows: Row[],
  old: Row[],
  bookId: string,
  allocate: () => number,
) {
  const pair = (a: number, b: number) =>
    [Math.min(a, b), Math.max(a, b)].join("/");
  const prior = new Map(
    old.map((edge) => [pair(edge.fromId, edge.toId), edge]),
  );
  if (prior.size !== old.length) throw Error("原包角色关系重复，请在原库核对");
  const nodes = new Map(actors.map((card, i) => [card.node, rows[i].id]));
  const links = new Map<string, Row>();
  for (const [i, card] of actors.entries())
    for (const link of card.links ?? []) {
      const fromId = rows[i].id,
        toId = nodes.get(link.to);
      if (toId === undefined || fromId === toId)
        throw Error("角色关系缺少端点");
      const key = pair(fromId, toId),
        first = links.get(key);
      if (!first) {
        const edge: Row = {
          ...(prior.get(key) ?? {
            id: allocate(),
            bookId,
            relationType: "other",
          }),
          fromId,
          toId,
          label: link.label,
        };
        delete edge.inkboatReverseLabel;
        links.set(key, edge);
      } else {
        if (first.fromId === fromId || first.inkboatReverseLabel !== undefined)
          throw Error("重复角色关系");
        if (prior.get(key)?.fromId === fromId)
          Object.assign(first, {
            fromId,
            toId,
            label: link.label,
            inkboatReverseLabel: first.label,
          });
        else first.inkboatReverseLabel = link.label;
      }
    }
  return [...links.values()];
}
