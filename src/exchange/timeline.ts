import { eventDate, eventFields } from "../core/dates.ts";
import type { Card } from "../core/cards.ts";
type Row = Record<string, any>;
const order = (a: Row, b: Row) =>
  (a.timeOrder ?? 0) - (b.timeOrder ?? 0) || a.id - b.id;
export function timelineCards(
  doc: Row,
  bookId: string,
  offset: number,
): Card[] {
  const events: Row[] = (doc.timelineEvents ?? []).slice().sort(order);
  const nodes = new Map<number, number>();
  const byKey = new Map<string, number>();
  const changed = () =>
    Error("时间线连线端点已变化，请保留原 ZIP 并在原版核对关联后重试");
  events.forEach((e, i) => {
    if (
      !Number.isSafeInteger(e.id) ||
      nodes.has(e.id) ||
      String(e.bookId) !== bookId ||
      typeof e.title !== "string" ||
      !Number.isFinite(e.timeOrder ?? 0) ||
      !Array.isArray(e.relatedEventIds ?? []) ||
      (e.inkboatRemoved !== undefined && typeof e.inkboatRemoved !== "boolean")
    )
      throw Error("时间线编号或归属异常");
    const key = e.inkboatEventKey;
    if (key !== undefined) {
      if (typeof key !== "string" || !key || byKey.has(key)) throw changed();
      byKey.set(key, e.id);
    }
    nodes.set(e.id, offset + i + 1);
  });
  // Positional labels are only safe for wholly unkeyed legacy documents.
  const keyed =
    byKey.size > 0 || events.some((e) => e.inkboatLinkTargets !== undefined);
  return events.map((e) => {
    const related = e.relatedEventIds ?? [],
      labels = e.inkboatLinkLabels;
    if (
      labels !== undefined &&
      (!Array.isArray(labels) ||
        labels.length !== related.length ||
        labels.some((s: unknown) => typeof s !== "string"))
    )
      throw Error("时间线连线标签异常");
    const targets = e.inkboatLinkTargets;
    if (
      keyed &&
      targets === undefined &&
      labels?.some((s: string) => s !== "关联")
    )
      throw Error(
        "时间线连线目标映射不完整，请保留原 ZIP，核对事件和连线文字后重试",
      );
    const indexes = new Map<number, number>();
    if (targets !== undefined) {
      if (
        !labels ||
        !Array.isArray(targets) ||
        targets.length !== related.length
      )
        throw changed();
      targets.forEach((key: unknown, i: number) => {
        const id = typeof key === "string" ? byKey.get(key) : undefined;
        if (id === undefined || indexes.has(id)) throw changed();
        indexes.set(id, i);
      });
    }
    return {
      kind: "时间线",
      title: e.title,
      content: e.summary ?? "",
      removed: e.inkboatRemoved ?? false,
      referenceId: e.id,
      node: nodes.get(e.id),
      event: Object.fromEntries(
        Object.keys(eventFields)
          .filter((k) => e[k] !== undefined)
          .map((k) => [k, e[k]]),
      ),
      links: related.map((id: unknown, i: number) => {
        const to = nodes.get(Number(id));
        if (!to || String(Number(id)) !== String(id))
          throw Error("时间线连线缺少端点");
        const position = targets === undefined ? i : indexes.get(Number(id));
        if (position === undefined) throw changed();
        indexes.delete(Number(id));
        return { to, label: labels?.[position] ?? "关联" };
      }),
    };
  });
}
export function saveEvents(
  doc: Row,
  bookId: string,
  cards: Card[],
  original: boolean,
  allocate: () => number,
) {
  if (original) timelineCards(doc, bookId, 0);
  const events = cards.filter((c) => c.kind === "时间线");
  if (!events.length) return false;
  const prior: Row[] = doc.timelineEvents ?? [],
    byId = new Map(prior.map((e) => [e.id, e]));
  const rows: Row[] = [],
    nodes = new Map<number, number>(),
    used = new Set<number>();
  let max = prior.reduce((n, e) => Math.max(n, e.timeOrder ?? 0), 0);
  for (const card of events) {
    let row: Row;
    if (original && card.referenceId !== undefined) {
      const old = byId.get(card.referenceId);
      if (!old || String(old.bookId) !== bookId || used.has(old.id))
        throw Error("时间线归属不明");
      used.add(old.id);
      row = { ...old };
    } else
      row = {
        id: allocate(),
        bookId,
        userId: "guest",
        lineType: "main",
        timeOrder: (max += 10),
        conflictLevel: 0,
        characterIds: [],
        settingIds: [],
        relatedEventIds: [],
        timeLabel: eventDate(card.title),
      };
    row.title = card.title;
    for (const key of ["timeOrder","lineType","conflictLevel"] as const)
      if(card.material?.[key]!==undefined)row[key]=card.material[key];
    for (const k of Object.keys(eventFields))
      if (card.event && Object.hasOwn(card.event, k))
        row[k] = card.event[k as keyof typeof eventFields];
    if (card.content || row.summary !== undefined) row.summary = card.content;
    if (card.removed) row.inkboatRemoved = true;
    else delete row.inkboatRemoved;
    if (card.node !== undefined) nodes.set(card.node, row.id);
    rows.push(row);
  }
  if (used.size !== prior.length)
    throw Error("无法定位原时间线，请保留原 ZIP 后重新导入");
  const byTarget = new Map(rows.map((r) => [String(r.id), r]));
  const keys = new Set(rows.map((r) => r.inkboatEventKey));
  events.forEach((c, i) => {
    const edges = c.links ?? [],
      row = rows[i];
    const ids = edges.map((l) => {
      const target = nodes.get(l.to);
      if (target === undefined) throw Error("时间线缺少端点");
      return String(target);
    });
    if (ids.length || row.relatedEventIds !== undefined)
      row.relatedEventIds = ids;
    if (edges.some((l) => l.label !== "关联")) {
      row.inkboatLinkLabels = edges.map((l) => l.label);
      row.inkboatLinkTargets = ids.map((id) => {
        const target = byTarget.get(id)!;
        if (!target.inkboatEventKey) {
          let key = "event-" + id;
          while (keys.has(key)) key += "-";
          keys.add(key);
          target.inkboatEventKey = key;
        }
        return target.inkboatEventKey;
      });
    } else {
      delete row.inkboatLinkLabels;
      delete row.inkboatLinkTargets;
    }
  });
  if (
    rows
      .slice()
      .sort(order)
      .some((r, i) => r !== rows[i])
  )
    rows.forEach((r, i) => (r.timeOrder = (i + 1) * 10));
  const next = new Map(rows.map((r) => [r.id, r]));
  const result = [
    ...prior.map((e) => next.get(e.id)!),
    ...rows.filter((e) => !byId.has(e.id)),
  ];
  if (JSON.stringify(result) === JSON.stringify(prior)) return false;
  doc.timelineEvents = result;
  return true;
}
