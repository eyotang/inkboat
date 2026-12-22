import { descriptions, validProfile, type Profile } from "../core/character.ts";
import type { Card } from "../core/cards.ts";
type Row = Record<string, any>;
// Older packages sometimes contain partial coordinates. Preserve those raw
// rows on export but leave their cards on the default ring until a move.
function positionOf(doc: Row, id: number) {
  const point = doc.characterCanvasPositions?.[id];
  if (Number.isSafeInteger(point?.x) && Number.isSafeInteger(point?.y))
    return { x: point.x as number, y: point.y as number };
}
// Older single-book files have a native position map but predate the local
// canvasPosition field. Match only the explicitly mapped row, never a name.
export function mergeActorPositions(
  local: (Card & { singleBookRow?: number })[],
  main: (Card & { singleBookRow?: number })[],
) {
  const positions = new Map(
    main
      .filter(
        (c) => c.kind === "角色" && c.singleBookRow != null && c.canvasPosition,
      )
      .map((c) => [c.singleBookRow, c.canvasPosition]),
  );
  for (const c of local) {
    if (c.kind !== "角色" || c.canvasPosition !== undefined) continue;
    const pos = positions.get(c.singleBookRow);
    if (pos) c.canvasPosition = { ...pos };
  }
}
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
const byOrder = (a: Row, b: Row) =>
  (a.sortNo ?? 0) - (b.sortNo ?? 0) || a.id - b.id;
export function readCharacters(doc: Row, bookId: string): Card[] {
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
        canvasPosition: positionOf(doc, row.id),
        node: i + 1,
      };
    });
  const lookup = new Map(cards.map((c) => [c.referenceId, c]));
  for (const edge of doc.characterRelations ?? []) {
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
    ((a.material ??= {}).relations ??= []).push({
      to: b.node!,
      id: edge.id,
      type: edge.relationType,
    });
    if (edge.inkboatReverseLabel !== undefined) {
      if (typeof edge.inkboatReverseLabel !== "string")
        throw Error("反向角色关系异常");
      (b.links ??= []).push({ to: a.node!, label: edge.inkboatReverseLabel });
      if (typeof edge.inkboatReverseType === "string")
        ((b.material ??= {}).relations ??= []).push({
          to: a.node!,
          type: edge.inkboatReverseType,
        });
    }
  }
  return cards;
}
export function saveCharacters(
  doc: Row,
  bookId: string,
  actors: Card[],
  original: boolean,
  allocate: () => number,
) {
  let changed = false;
  const rows: Row[] = (doc.characters ??= []);
  const order: Row[] = [];
  const seen = new Set<number>();
  for (const card of actors) {
    let row: Row;
    if (original && card.referenceId !== undefined) {
      const prior = rows.find((r) => r.id === card.referenceId);
      if (!prior || String(prior.bookId) !== bookId || seen.has(prior.id))
        throw Error("无法定位原角色");
      row = prior;
      seen.add(row.id);
    } else {
      let id = allocate();
      // Do not reuse a dangling position belonging to a deleted character.
      while (Object.hasOwn(doc.characterCanvasPositions ?? {}, id))
        id = allocate();
      row = {
        id,
        bookId,
        gender: 2,
        role: 0,
        sortNo: rows.length + 1,
      };
      rows.push(row);
      changed = true;
    }
    order.push(row);
    const pos = card.canvasPosition;
    if (pos) {
      const old = positionOf(doc, row.id);
      if (!old || old.x !== pos.x || old.y !== pos.y) {
        const positions = (doc.characterCanvasPositions ??= {});
        if (typeof positions !== "object" || Array.isArray(positions))
          throw Error("原包角色位置格式异常");
        positions[row.id] = { ...positions[row.id], x: pos.x, y: pos.y };
        changed = true;
      }
    }
    const before = JSON.stringify(row);
    if (card.removed) row.inkboatRemoved = true;
    else delete row.inkboatRemoved;
    const group = card.character?.group?.trim();
    if (group !== undefined) {
      const groups: Row[] = doc.characterGroups ?? [];
      const selected = groups.find(
        (g) =>
          String(g.id) === card.material?.groupId && g.title.trim() === group,
      );
      if (selected && String(row.groupId) !== String(selected.id))
        row.groupId = selected.id;
      const prior = groups.find(
        (g) => row.groupId != null && String(g.id) === String(row.groupId),
      );
      if ((prior?.title?.trim() ?? "") !== group) {
        const matches = groups.filter((g) => g.title.trim() === group);
        if (matches.length > 1) throw Error("同名角色分组，请先区分");
        if (!group) row.groupId = null;
        else if (matches.length) row.groupId = matches[0].id;
        else {
          row.groupId = allocate();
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
    const links = projectEdges(actors, order, old, bookId, allocate);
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
              r.relationType === e.relationType &&
              r.inkboatReverseLabel === e.inkboatReverseLabel &&
              r.inkboatReverseType === e.inkboatReverseType,
          ),
      )
    ) {
      doc.characterRelations = links;
      changed = true;
    }
  }
  return changed;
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
  type Direction = {
    fromId: number;
    toId: number;
    label: string;
    type?: string;
    id?: number;
  };
  const links = new Map<string, Direction[]>();
  for (const [i, card] of actors.entries())
    for (const link of card.links ?? []) {
      const fromId = rows[i].id,
        toId = nodes.get(link.to);
      if (toId === undefined || fromId === toId)
        throw Error("角色关系缺少端点");
      const key = pair(fromId, toId),
        directions = links.get(key) ?? [];
      if (directions.some((e) => e.fromId === fromId))
        throw Error("重复角色关系");
      const meta = card.material?.relations?.find((r) => r.to === link.to);
      directions.push({
        fromId,
        toId,
        label: link.label,
        type: link.relationType ?? meta?.type,
        id: link.materialId ?? meta?.id,
      });
      links.set(key, directions);
    }
  const byId = new Map(old.map((e) => [e.id, e]));
  return Array.from(links, ([key, directions]) => {
    const previous = prior.get(key);
    const main =
      directions.find((d) => d.fromId === previous?.fromId) ??
      directions.find((d) => d.id != null) ??
      directions[0];
    const reverse = directions.find((d) => d !== main);
    const source =
      (main.id == null ? undefined : byId.get(main.id)) ?? previous;
    const edge: Row = {
      ...(source ?? { id: allocate(), bookId, relationType: "other" }),
      fromId: main.fromId,
      toId: main.toId,
      label: main.label,
      ...(main.type ? { relationType: main.type } : {}),
    };
    if (reverse) edge.inkboatReverseLabel = reverse.label;
    else delete edge.inkboatReverseLabel;
    if (reverse?.type) edge.inkboatReverseType = reverse.type;
    else delete edge.inkboatReverseType;
    return edge;
  });
}
