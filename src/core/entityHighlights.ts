import type { Card } from "./cards.ts";
import { roles } from "./character.ts";
import { worldTypes } from "./world.ts";
import { referenceText } from "./referenceTreeText.ts";

export type EntityGroup = { name: string; cards: Card[] };
export type EntitySpan = { from: number; to: number; group: EntityGroup };
type Branch = { next: Map<string, Branch>; group?: EntityGroup };
const branch = (): Branch => ({ next: new Map() });
const latin = /[\p{Script=Latin}\d_]/u;
const id = (c: Card) => String(c.materialId ?? c.node ?? "");
const boundary = (text: string, at: number, end: number) =>
  !(latin.test(text[at]) && at > 0 && latin.test(text[at - 1])) &&
  !(latin.test(text[end - 1]) && end < text.length && latin.test(text[end]));
export function entityIndex(cards: Card[], dismissed: readonly string[]) {
  const exclude = new Set(dismissed),
    root = branch();
  const groups = new Map<string, EntityGroup>();
  let characters = 0;
  for (const card of cards) {
    if (
      card.removed ||
      !card.title.trim() ||
      (card.kind !== "角色" && card.kind !== "设定")
    )
      continue;
    const person = card.kind === "角色";
    if (person && ++characters > 500) continue;
    for (const entry of [
      card.title,
      ...(person ? (card.character?.aliases ?? []) : []),
    ]) {
      const name = entry.trim();
      if (!name || exclude.has(name)) continue;
      let group = groups.get(name);
      if (!group) {
        group = { name, cards: [] };
        groups.set(name, group);
        let current = root;
        for (let j = 0; j < name.length; j++) {
          let child = current.next.get(name[j]);
          if (!child) current.next.set(name[j], (child = branch()));
          current = child;
        }
        current.group = group;
      }
      if (!group.cards.includes(card)) group.cards.push(card);
    }
  }
  for (const group of groups.values())
    group.cards.sort((a, b) =>
      a.kind === b.kind
        ? id(a).localeCompare(id(b))
        : a.kind === "角色"
          ? -1
          : 1,
    );
  // Read UTF-16 positions directly. Consume the longest name even when
  // rejected by the Latin word boundary, as the original editor does.
  function scan(text: string, base = 0) {
    const spans: EntitySpan[] = [];
    for (let i = 0; i < text.length && groups.size; ) {
      let node: Branch | undefined = root,
        group: EntityGroup | undefined;
      for (let j = i; j < text.length; j++) {
        node = node.next.get(text[j]);
        if (!node) break;
        if (node.group) group = node.group;
      }
      if (!group) {
        i++;
        continue;
      }
      const end = i + group.name.length;
      if (boundary(text, i, end))
        spans.push({ from: base + i, to: base + end, group });
      i = end;
    }
    return spans;
  }
  return { groups, scan };
}
export function describeEntity(card: Card) {
  const c = card.character;
  const label =
    card.kind === "角色"
      ? (roles[c?.role ?? -1] ?? "角色")
      : (worldTypes[card.world?.type ?? -1] ?? "其他");
  const details =
    card.kind === "设定"
      ? referenceText(card)
      : [
          c?.appearance && "外貌：" + c.appearance,
          c?.personality && "性格：" + c.personality,
          c?.background && "背景：" + c.background,
          c?.ability && "能力：" + c.ability,
        ]
          .filter(Boolean)
          .join("；");
  const text = details.replace(/\s+/g, " ").trim();
  const summary =
    text.length > 120
      ? text
          .slice(0, 120)
          .replace(/[\uD800-\uDBFF]$/, "")
          .trim() + "..."
      : text;
  return { name: card.title.trim(), kind: card.kind, label, summary };
}
export function atPosition(spans: EntitySpan[], pos: number) {
  let low = 0,
    high = spans.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (spans[mid].from <= pos) low = mid + 1;
    else high = mid;
  }
  const item = spans[low - 1];
  return item && pos <= item.to ? item : undefined;
}

// Ordered, non-overlapping native ranges. Include a name crossing either
// edge, but exclude one ending immediately before the first visible glyph.
export function entityWindow(spans: EntitySpan[], start: number, end: number) {
  let lo = 0,
    hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (spans[mid].to <= start) lo = mid + 1;
    else hi = mid;
  }
  const first = lo;
  hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (spans[mid].from < end) lo = mid + 1;
    else hi = mid;
  }
  return { first, after: lo };
}
