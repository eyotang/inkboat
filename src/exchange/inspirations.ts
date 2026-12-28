import { independentTag, type Card } from "../core/cards.ts";
import { newInspiration, parseNote } from "../core/inspiration.ts";

type Settings = Record<string, string>;
type Origin = Pick<NonNullable<Card["sparkOrigin"]>, "source" | "batch">;
type Note = {
  id: number;
  content?: string;
  tag?: string;
  isPinned?: number;
  updateTime?: string;
  createTime?: string;
};
export const inspirationKey = "ew-local-inspirations";
function records(settings: Settings): Note[] {
  const raw = settings[inspirationKey];
  if (raw === undefined || raw === "") return [];
  const rows = JSON.parse(raw);
  const ids = new Set<number>();
  if (!Array.isArray(rows)) throw Error("灵感列表异常");
  for (const row of rows) {
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      ids.has(row.id) ||
      [row.content, row.tag, row.updateTime, row.createTime].some(
        (v) => v != null && typeof v !== "string",
      ) ||
      (row.isPinned != null && ![0, 1].includes(row.isPinned))
    )
      throw Error("灵感编号重复或内容异常");
    ids.add(row.id);
  }
  return rows;
}
function stamp(row: Note) {
  const n = Date.parse(
    (row.updateTime || row.createTime || "").replace(" ", "T"),
  );
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function date(n: number) {
  const d = new Date(n);
  const pad = (v: number) => String(v).padStart(2, "0");
  return (
    d.getFullYear() +
    "-" +
    [d.getMonth() + 1, d.getDate()].map(pad).join("-") +
    " " +
    [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(":")
  );
}
function display(row: Note) {
  const tag = row.tag?.trim(),
    body = row.content ?? "";
  return !tag || body === "#" + tag || body.startsWith("#" + tag + " ")
    ? body
    : "#" + tag + (body ? " " + body : "");
}
export function readInspirations(settings: Settings, origin: Origin): Card[] {
  return records(settings)
    .reverse()
    .map((row) => ({
      ...newInspiration(display(row)),
      sparkUpdated: stamp(row),
      pinned: !!row.isPinned,
      sparkOrigin: { ...origin, id: row.id },
    }));
}
function fields(card: Card) {
  const tag = independentTag(card);
  return tag ? { content: card.content, tag } : parseNote(card.content);
}
function allocate(rows: Note[]) {
  let id = 0;
  for (const row of rows) id = Math.min(id, row.id);
  return () => {
    if (!Number.isSafeInteger(--id)) throw Error("灵感编号已用尽");
    return id;
  };
}
// Work on a parsed copy of this export's settings. Preserve original fields,
// ordering, and rows that predate editable imports.
export function saveInspirations(
  settings: Settings,
  cards: Card[],
  origin: Origin | null,
  includeLocal: boolean,
) {
  const imported = new Map<number, Card>(),
    added: Card[] = [];
  for (const card of cards) {
    const link = card.sparkOrigin;
    if (!link) {
      if (includeLocal && !card.removed) added.push(card);
      continue;
    }
    if (link.source !== origin?.source || link.batch !== origin.batch) continue;
    if (imported.has(link.id)) throw Error("灵感来源重复");
    imported.set(link.id, card);
  }
  if (!imported.size && !added.length) return false;
  const rows = records(settings),
    next = allocate(rows);
  let changed = false;
  const saved = rows.filter((row) => {
    const card = imported.get(row.id);
    if (!card) return true;
    imported.delete(row.id);
    if (card.removed) {
      changed = true;
      return false;
    }
    if (card.content !== display(row)) {
      const { content, tag } = fields(card);
      row.content = content;
      if (tag) row.tag = tag;
      else delete row.tag;
      row.updateTime = date(card.sparkUpdated ?? stamp(row));
      changed = true;
    }
    if (!!card.pinned !== !!row.isPinned) {
      row.isPinned = Number(!!card.pinned);
      changed = true;
    }
    return true;
  });
  if (imported.size) throw Error("原包缺少对应灵感");
  if (!changed && !added.length) return false;
  const fresh = added.map((card) => {
    const { content, tag } = fields(card);
    const time = date(card.sparkUpdated ?? 0);
    return {
      id: next(),
      content,
      tag: tag || undefined,
      isPinned: Number(!!card.pinned),
      createTime: time,
      updateTime: time,
    };
  });
  settings[inspirationKey] = JSON.stringify([...fresh.reverse(), ...saved]);
  return true;
}
export function mergeInspirations(target: Settings, source: Settings) {
  const rows = records(target),
    incoming = records(source);
  const ids = new Set(rows.map((r) => r.id));
  const next = allocate([...rows, ...incoming]);
  for (const row of incoming) if (ids.has(row.id)) row.id = next();
  target[inspirationKey] = JSON.stringify([...rows, ...incoming]);
}
