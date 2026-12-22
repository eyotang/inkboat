import { cardDetails, type Card } from "./cards.ts";
import { referenceProjection } from "./referenceTreeHtml.ts";
import { storyKey, type Stories } from "./stories.ts";
import { materialVolumes } from "./materialVolumes.ts";
import {
  specs,
  validateReferenceArgs,
  type MaterialKind,
  type MaterialFields,
  type MaterialData,
} from "./materialContract.ts";
import type { Library } from "./library.ts";

export type Owner = Library["books"][number] & { materials?: MaterialData };
export type Entry = {
  id: string;
  entity?: MaterialKind;
  collection: string;
  fields: MaterialFields;
  card?: Card;
  edge?: NonNullable<Card["links"]>[number];
  row?: Record<string, unknown>;
  chapter?: Owner["chapters"][number];
  key?: string;
};
const kinds: Partial<Record<Card["kind"], MaterialKind>> = {
  大纲: "outline",
  角色: "character",
  设定: "world_setting",
  时间线: "timeline_event",
};
export const cardKinds: Partial<Record<MaterialKind, Card["kind"]>> = {
  outline: "大纲",
  character: "角色",
  world_setting: "设定",
  timeline_event: "时间线",
};
export const graphKinds = [
  "storyline",
  "storyline_node",
  "storyline_relation",
  "storyline_node_relation",
  "plot_binding",
] as const;
export const graphTable = (entity: MaterialKind) =>
  specs[entity].collection as Exclude<keyof Stories, "timelineLinks">;
export const identifier = (row: Entry) => row.collection + "/" + row.id;
export const lookup = (entries: Entry[], collection: string, id: unknown) =>
  entries.find((e) => e.collection === collection && e.id === String(id));
export const titleOf = (row: Entry) =>
  String(
    row.fields.name ||
      row.fields.title ||
      row.fields.label ||
      row.fields.anchorLabel ||
      row.fields.description ||
      "",
  );
export const snapshot = (row: Entry) =>
  JSON.stringify([
    row.fields,
    row.key ?? null,
    row.card?.content ?? null,
    row.card ? (nativeId(row.card) ?? null) : null,
  ]);
export function initialFields(entity: MaterialKind) {
  return Object.fromEntries(
    Object.entries(specs[entity].fields).map(([k, f]) => [
      k,
      Array.isArray(f.default) ? [] : f.default,
    ]),
  ) as MaterialFields;
}
// Old local cards without a native row keep their number across list reorders.
// Applying a candidate pins the number on its target before the first edit.
function fallback(seed: string, used: Set<string>) {
  let n = 0;
  for (let i = 0; i < seed.length; i++)
    n = (Math.imul(n, 31) + seed.charCodeAt(i)) >>> 0;
  let value = -(n + 1);
  while (used.has(String(value))) value--;
  return String(value);
}
function nativeId(card: Card) {
  return (
    card.referenceId ??
    (card as Card & { singleBookRow?: number }).singleBookRow ??
    card.materialId
  );
}
export function indexMaterials(owner: Owner, allowed: Card[]) {
  const entries: Entry[] = [],
    used = new Map<string, Set<string>>();
  const ids = (collection: string) => {
    if (!used.has(collection)) used.set(collection, new Set());
    return used.get(collection)!;
  };
  function add(row: Entry) {
    const set = ids(row.collection);
    if (set.has(row.id)) throw Error("资料编号重复，请先核对" + row.collection);
    set.add(row.id);
    entries.push(row);
    return row;
  }
  function entry(
    entity: MaterialKind,
    id: unknown,
    fields: MaterialFields,
    extra: Partial<Entry> = {},
  ) {
    const collection = specs[entity].collection;
    return add({
      entity,
      collection,
      id: String(id),
      fields: { ...initialFields(entity), ...fields },
      ...extra,
    });
  }
  for (const v of materialVolumes(owner))
    entry("volume", v.volumeId, { title: v.标题, summary: v.summary });
  owner.chapters.forEach((chapter, i) =>
    add({
      id: String(i + 1),
      collection: "chapters",
      chapter,
      fields: { title: chapter.title, volume: chapter.volume },
      key: JSON.stringify([
        storyKey(chapter),
        chapter.created,
        chapter.saved,
        chapter.edited,
        chapter.body.length,
      ]),
    }),
  );
  const approved = new Set(allowed);
  const visible = owner.cards.filter(
    (c) => approved.has(c) && !c.removed && kinds[c.kind],
  );
  const trusted =
    !owner.archive ||
    owner.cards.every(
      (c) => c.removed || c.referenceId === undefined || approved.has(c),
    );
  if (trusted)
    for (const g of owner.materials?.groups ?? []) {
      const collection =
        g.entity === "character" ? "characterGroups" : "worldSettingGroups";
      add({ collection, id: String(g.id), fields: { title: g.title } });
    }
  if (trusted)
    for (const f of owner.materials?.folders ?? [])
      entry(
        "outline",
        f.id,
        {
          title: f.title,
          nodeType: 0,
          parentId: f.parentId,
          content: f.content,
        },
        { row: f },
      );
  const cardMap = new Map<Card, Entry>();
  const order = [
    ...visible.filter((c) => nativeId(c) != null),
    ...visible.filter((c) => nativeId(c) == null),
  ];
  for (const c of order) {
    const entity = kinds[c.kind]!,
      collection = specs[entity].collection;
    const id = String(
      nativeId(c) ??
        fallback(JSON.stringify([c.kind, c.title, c.content]), ids(collection)),
    );
    const fields: MaterialFields = {};
    if (entity === "character" || entity === "world_setting") {
      fields.name = c.title;
      const data = entity === "character" ? c.character : c.world;
      const name = data?.group;
      if (name) {
        const list =
          entity === "character" ? "characterGroups" : "worldSettingGroups";
        const matches = entries.filter(
          (row) => row.collection === list && row.fields.title === name,
        );
        const group =
          matches.find((row) => row.id === c.material?.groupId) ??
          (matches.length < 2
            ? (matches[0] ??
              add({
                id: fallback(name, ids(list)),
                collection: list,
                fields: { title: name },
              }))
            : undefined);
        fields.groupId = group?.id ?? null;
      }
      if (c.character)
        for (const [key, value] of Object.entries(c.character))
          if (Object.hasOwn(specs[entity].fields, key) && value !== undefined)
            fields[key] = value;
      if (entity === "world_setting")
        Object.assign(fields, {
          detail: c.content,
          type: c.world?.type ?? 5,
          relatedChapterIds: c.material?.relatedChapterIds ?? [],
        });
    } else {
      fields.title = c.title;
      if (entity === "outline")
        Object.assign(fields, {
          content: c.content,
          parentId: c.material?.parentId ?? "0",
          nodeType: 1,
        });
      else {
        const link = owner.stories?.timelineLinks.find(
          (l) => String(l.eventId) === storyKey(c),
        );
        Object.assign(fields, {
          summary: c.content,
          storylineId: link ? String(link.storylineId) : null,
        });
        for (const values of [c.event, c.material])
          for (const [k, v] of Object.entries(values ?? {}))
            if (
              k !== "relations" &&
              Object.hasOwn(specs[entity].fields, k) &&
              v !== undefined &&
              typeof v !== "boolean"
            )
              fields[k] = v as MaterialFields[string];
      }
    }
    cardMap.set(c, entry(entity, id, fields, { card: c }));
  }
  for (const [c, row] of cardMap)
    for (const edge of c.links ?? []) {
      const dest = visible.find((x) => x.node === edge.to);
      if (!dest) continue;
      const other = cardMap.get(dest)!;
      if (c.kind === "角色") {
        const meta = c.material?.relations?.find((r) => r.to === edge.to);
        const id =
          edge.materialId ??
          meta?.id ??
          fallback(row.id + "/" + other.id, ids("characterRelations"));
        entry(
          "character_relation",
          id,
          {
            fromId: Number(row.id),
            toId: Number(other.id),
            label: edge.label,
            relationType: edge.relationType ?? meta?.type ?? "other",
          },
          { card: c, edge },
        );
      } else if (c.kind === "时间线")
        (row.fields.relatedEventIds as string[]).push(other.id);
    }
  if (trusted && owner.stories)
    for (const kind of graphKinds) {
      const table = graphTable(kind);
      for (const item of owner.stories[table]) {
        const row = item as Record<string, unknown>;
        if (row.deletedAt != null || row.inkboatRemoved === true) continue;
        const fields: MaterialFields = {};
        for (const k of Object.keys(specs[kind].fields)) {
          const value = row[k] ?? (k === "title" ? row.name : undefined);
          if (value !== undefined) fields[k] = value as MaterialFields[string];
        }
        const id = item.id ?? fallback(JSON.stringify(fields), ids(table));
        entry(kind, id, fields, { row });
      }
    }
  // Native links identify chapters/cards by source or story key. Agent calls
  // use the current directory's public IDs; never guess from a duplicate title.
  const byKey = new Map<string, string>();
  for (const row of entries) {
    const key = row.chapter
      ? storyKey(row.chapter)
      : row.card && !row.edge
        ? storyKey(row.card)
        : "";
    if (key) byKey.set(row.collection + "/" + key, row.id);
  }
  for (const row of entries) {
    if (!row.entity) continue;
    for (const [k, f] of Object.entries(specs[row.entity].fields)) {
      const collection = f.reference;
      if (
        !collection ||
        !["characters", "chapters", "worldSettings", "timelineEvents"].includes(
          collection,
        ) ||
        row.edge ||
        k === "relatedEventIds"
      )
        continue;
      const v = row.fields[k];
      if (v == null || v === "") continue;
      const resolve = (value: string | number) =>
        byKey.get(collection + "/" + value) ?? "";
      row.fields[k] = Array.isArray(v)
        ? v.map(resolve).filter(Boolean)
        : resolve(v) || null;
    }
  }
  return entries;
}
function clip(s: string, n: number) {
  return s.length <= n
    ? s
    : s.slice(0, n).replace(/[\uD800-\uDBFF]$/, "") + "…";
}
export function materialReferences(
  owner: Owner,
  cards: Card[],
  args: Record<string, unknown> = {},
) {
  validateReferenceArgs(args);
  const rows = indexMaterials(owner, cards);
  const active = cards.filter(
    (c) => owner.cards.includes(c) && !c.removed && c.kind !== "提示词",
  );
  const summaries = active.slice(-12).map((c) => {
    const row = rows.find((x) => x.card === c && !x.edge);
    return {
      id: row?.id,
      entity: row?.entity,
      类别: c.kind,
      标题: clip(c.title, 80),
      内容: clip(cardDetails(c), 420),
    };
  });
  const out: Record<string, Record<string, unknown>[]> = {};
  const list = rows.filter(
    (r) =>
      r.collection !== "chapters" &&
      (!args.entity
        ? r.entity !== "volume"
        : r.entity === args.entity ||
          (args.entity === "character" && r.collection === "characterGroups") ||
          (args.entity === "world_setting" &&
            r.collection === "worldSettingGroups")),
  );
  let at = Number(args.offset ?? 0),
    size = 0;
  while (at < list.length) {
    const r = list[at],
      item: Record<string, unknown> = { id: r.id };
    for (const [key, value] of Object.entries(r.fields)) {
      if (
        typeof value === "string" &&
        ((r.entity === "outline" && key === "content") ||
          (r.entity === "world_setting" && key === "detail"))
      ) {
        const plain = referenceProjection(value);
        if (plain !== value) {
          item[key] = clip(plain, 1200);
          // Explicitly detect an intervening image-only change as a new
          // read version, even if the projected text is identical.
          item.sourceRevision = fallback(value, new Set());
          item.truncated = true;
          continue;
        }
      }
      const shown =
        typeof value === "string"
          ? clip(value, 1200)
          : Array.isArray(value)
            ? value.slice(0, 40).map((t) => clip(String(t), 120))
            : value;
      item[key] = shown;
      if (JSON.stringify(shown) !== JSON.stringify(value))
        item.truncated = true;
    }
    const len = JSON.stringify(item).length;
    if (size && size + len > 16000) break;
    (out[r.collection] ??= []).push(item);
    size += len;
    at++;
  }
  return JSON.stringify({
    可用数: active.length,
    资料: args.entity ? [] : summaries,
    bookId: String(owner.localBookId),
    ...out,
    offset: at < list.length ? at : undefined,
  });
}
