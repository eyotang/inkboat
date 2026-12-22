import type { Card } from "./cards.ts";
import { groupOf } from "./provenance.ts";
import { worldTypes } from "./world.ts";
import type { Library } from "./library.ts";
import type { PromptEdits } from "./prompts/catalog.ts";
import { promptMessages, resolvePrompt } from "./prompts/resolve.ts";

export type LoreBook = Library["books"][number];
export type LoreKind = "角色" | "世界";
export type LoreItem = Card | number; // a number is a legacy unmaterialized world point
export type LoreGroup = { key: string; title: string; id?: number };
export type PolishField =
  | "appearance"
  | "personality"
  | "background"
  | "content";
export const loose = { key: "none", title: "未分组" };
export const cardKind = (kind: LoreKind): "角色" | "设定" =>
  kind === "世界" ? "设定" : "角色";
export const entity = (kind: LoreKind) =>
  kind === "世界" ? "world_setting" : "character";
const real = (b: LoreBook, k: LoreKind) =>
  (b.materials?.groups ?? []).filter((g) => g.entity === entity(k));
export function loreGroup(b: LoreBook, k: LoreKind, c: Card): LoreGroup {
  const name = groupOf(c);
  if (!name) return loose;
  const matches = real(b, k).filter((g) => g.title === name);
  const group =
    matches.find((g) => String(g.id) === c.material?.groupId) ??
    (matches.length === 1 ? matches[0] : undefined);
  return group
    ? { key: "id:" + group.id, title: name, id: group.id }
    : { key: "name:" + name, title: name };
}
export function loreGroups(b: LoreBook, k: LoreKind) {
  const groups: LoreGroup[] = real(b, k).map((g) => ({
    key: "id:" + g.id,
    title: g.title,
    id: g.id,
  }));
  const known = new Set(groups.map((g) => g.key));
  for (const c of b.cards)
    if (!c.removed && c.kind === cardKind(k)) {
      const g = loreGroup(b, k, c);
      if (g !== loose && !known.has(g.key)) {
        groups.push(g);
        known.add(g.key);
      }
    }
  return [...groups, loose];
}
const world = (b: LoreBook) => b.prosePlan?.worldItems ?? [];
const guide = (b: LoreBook) =>
  world(b)
    .map((s, i) => i + 1 + ". " + s)
    .join("\n");
function mirrorsWorld(b: LoreBook, c: Card) {
  return (
    c.kind === "设定" &&
    c.referenceId === undefined &&
    c.title === "世界观要点" &&
    !!guide(b) &&
    guide(b) === c.content
  );
}
export function loreItems(b: LoreBook, k: LoreKind): LoreItem[] {
  const list: LoreItem[] = b.cards.filter(
    (c) => c.kind === cardKind(k) && !c.removed,
  );
  if (k === "世界" && !b.cards.some((c) => mirrorsWorld(b, c)))
    world(b).forEach((s, i) => {
      if (s.trim()) list.push(i);
    });
  return list;
}
export function loreForm(b: LoreBook, k: LoreKind, item?: LoreItem) {
  const c = typeof item === "object" ? item : undefined,
    p = c?.character;
  return {
    title: typeof item === "number" ? (world(b)[item] ?? "") : (c?.title ?? ""),
    content: c?.content ?? "",
    group: c ? loreGroup(b, k, c).key : loose.key,
    type: c?.world?.type ?? 5,
    aliases: p?.aliases?.join("、") ?? "",
    tags: p?.tags?.join("、") ?? "",
    age: p?.age ?? "",
    gender: p?.gender ?? 0,
    role: p?.role ?? 0,
    appearance: p?.appearance ?? "",
    personality: p?.personality ?? "",
    background: p?.background ?? "",
    ability: p?.ability ?? "",
    voice: p?.voice ?? "",
  };
}
export type LoreForm = ReturnType<typeof loreForm>;
export function loreStamp(b: LoreBook, item: LoreItem) {
  return JSON.stringify(
    typeof item === "number"
      ? world(b)
      : [
          item.kind,
          item.title,
          item.content,
          item.character,
          item.world,
          item.material?.groupId,
          item.removed,
          mirrorsWorld(b, item),
        ],
  );
}
export function words(text: string, name?: string) {
  return [
    ...new Set(
      text
        .split(/[、，,;；\n]/)
        .map((v) => v.trim())
        .filter((s) => s && s !== name?.trim()),
    ),
  ];
}
export function conflicts(
  b: LoreBook,
  active: LoreItem | undefined,
  f: LoreForm,
) {
  const aliases = new Set(
    [f.title.trim(), ...words(f.aliases)].filter(Boolean),
  );
  const hits: string[] = [];
  for (const c of b.cards)
    if (c.kind === "角色" && !c.removed && c !== active)
      for (const s of new Set([c.title, ...(c.character?.aliases ?? [])]))
        if (aliases.has(s.trim()))
          hits.push("「" + s.trim() + "」也用于「" + c.title + "」");
  return hits.join("；");
}
export function matchesLore(
  b: LoreBook,
  k: LoreKind,
  item: LoreItem,
  query: string,
  workflow: boolean,
) {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  const f = loreForm(b, k, item);
  const fields =
    k === "世界"
      ? [
          f.title,
          f.content,
          worldTypes[f.type],
          typeof item === "object" ? groupOf(item) || loose.title : loose.title,
        ]
      : workflow
        ? [f.title, f.aliases, f.tags, f.appearance, f.personality]
        : [f.title, f.aliases];
  return fields.some((s) => s.toLowerCase().includes(term));
}
export function reserveLoreId(b: LoreBook) {
  const used = new Set([
    ...(b.materials?.groups ?? []).map((g) => g.id),
    ...b.cards.flatMap((c) => [
      c.materialId,
      c.referenceId,
      Number(c.material?.groupId),
    ]),
  ]);
  let id = -Date.now();
  while (used.has(id)) id--;
  return id;
}
export function assignGroup(c: Card, g: LoreGroup) {
  const name = g.key === loose.key ? "" : g.title;
  if (c.kind === "角色") c.character = { ...c.character, group: name };
  else c.world = { type: 5, ...c.world, group: name };
  (c.material ??= {}).groupId = g.id == null ? null : String(g.id);
}
export function writeLore(
  b: LoreBook,
  k: LoreKind,
  item: LoreItem | undefined,
  f: LoreForm,
  g: LoreGroup,
) {
  const create = typeof item !== "object";
  const card: Card = create
    ? {
        kind: cardKind(k),
        removed: false,
        title: "",
        content: "",
        materialId: reserveLoreId(b),
      }
    : item;
  const prior = loreForm(b, k, item);
  // An outline can contain a generated "世界观要点" card plus its source
  // list. Retire the identical projection when the author takes over a card.
  if (typeof item === "number") world(b).splice(item, 1);
  if (
    mirrorsWorld(b, card) &&
    (card.content !== f.content || card.title !== f.title)
  )
    delete b.prosePlan!.worldItems;
  card.title = f.title.trim();
  if (k === "角色") {
    const profile = card.character ?? {};
    for (const field of [
      "age",
      "appearance",
      "personality",
      "background",
      "ability",
      "voice",
    ] as const)
      if (create || f[field] !== prior[field]) profile[field] = f[field].trim();
    for (const field of ["gender", "role"] as const)
      if (create || f[field] !== prior[field]) profile[field] = f[field];
    if (create || f.aliases !== prior.aliases || f.title !== prior.title)
      profile.aliases = words(f.aliases, f.title);
    if (create || f.tags !== prior.tags) profile.tags = words(f.tags);
    card.character = profile;
  } else {
    card.world = { ...card.world, type: f.type };
    if (card.content !== f.content) {
      if (
        create ||
        card.material?.plainHtml ||
        !/<[a-z]+[\s>]/i.test(card.content)
      )
        (card.material ??= {}).plainHtml = true;
      card.content = f.content.trim();
    }
  }
  if (prior.group !== g.key) assignGroup(card, g);
  if (create) b.cards.push(card);
  return card;
}
export function removeLore(b: LoreBook, item: LoreItem) {
  if (typeof item === "number") {
    const card: Card = {
      kind: "设定",
      title: world(b)[item],
      content: "",
      removed: true,
      world: { type: 5 },
      materialId: reserveLoreId(b),
    };
    b.cards.push(card);
    world(b).splice(item, 1);
  } else {
    if (mirrorsWorld(b, item)) delete b.prosePlan!.worldItems;
    item.removed = true;
  }
}
export function lorePrompt(f: LoreForm, key: PolishField, edits: PromptEdits) {
  const w = key === "content";
  const system = resolvePrompt(edits, "reference-polish", w ? "richTextSystem" : "characterSystem");
  const task = resolvePrompt(edits, "reference-polish", (w ? "setting" : key) + "Task", {
    名称说明: f.title ? "《" + f.title + "》" : "",
  });
  const user = ["【原文】", f[key].trim(), "【任务】" + task.text].join("\n");
  return {
    input: system.text + "\n" + user,
    messages: promptMessages(system, user, task),
    temperature: task.temperature,
  };
}
