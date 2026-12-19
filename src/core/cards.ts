import { eventFields } from "./dates.ts";
import { validWorld, worldInfo, type World } from "./world.ts";
import { describe, validProfile, type Profile } from "./character.ts";
import { compareEvents, type EventFields } from "./dates.ts";
export const kinds = [
  "大纲",
  "角色",
  "设定",
  "时间线",
  "灵感",
  "参考",
  "提示词",
  "词库",
] as const;
export type Kind = (typeof kinds)[number];
export type Card = {
  world?: World;
  character?: Profile;
  referenceId?: number;
  reviewedGroup?:string;
  event?: EventFields;
  tag?: string;
  syncJot?: boolean;
  node?: number;
  links?: { to: number; label: string }[];
  kind: Kind;
  title: string;
  content: string;
  removed: boolean;
};
export function validateCards(cards: Card[]) {
  if (
    !Array.isArray(cards) ||
    cards.some(
      (c) =>
        !c ||
        (c.syncJot !== undefined &&
          (typeof c.syncJot !== "boolean" || c.kind !== "灵感")) ||
        (c.referenceId !== undefined &&
          (!["角色", "时间线", "设定"].includes(c.kind) ||
            !Number.isSafeInteger(c.referenceId))) ||
        (c.world !== undefined &&
          (c.kind !== "设定" || !validWorld(c.world))) ||
        (c.event !== undefined &&
          (c.kind !== "时间线" ||
            !c.event ||
            typeof c.event !== "object" ||
            Array.isArray(c.event) ||
            Object.values(c.event).some((v) => typeof v !== "string"))) ||
        (c.character !== undefined &&
          (c.kind !== "角色" || !validProfile(c.character))) ||
        !kinds.includes(c.kind) ||
        typeof c.title !== "string" ||
        typeof c.content !== "string" ||
        typeof c.removed !== "boolean",
    )
  )
    throw Error("参考卡异常");
  const nodes = new Map<number, Kind>();
  for (const c of cards) {
    if (c.node !== undefined) {
      if (
        !Number.isSafeInteger(c.node) ||
        c.node <= 0 ||
        c.node > Number.MAX_SAFE_INTEGER - 2 ||
        nodes.has(c.node)
      )
        throw Error("节点异常");
      nodes.set(c.node, c.kind);
    }
  }
  for (const c of cards) {
    if (c.links === undefined) continue;
    const seen = new Set<number>();
    if (!c.node || !Array.isArray(c.links)) throw Error("关系异常");
    for (const l of c.links) {
      if (
        !l ||
        l.to === c.node ||
        nodes.get(l.to) !== c.kind ||
        seen.has(l.to) ||
        typeof l.label !== "string"
      )
        throw Error("关系异常");
      seen.add(l.to);
    }
  }
}
export function findCards(
  cards: Card[],
  kind: Kind,
  q: string,
  removed: boolean,
) {
  const term = q.trim().toLowerCase();
  const results = cards.filter(
    (c) =>
      c.kind === kind &&
      c.removed === removed &&
      (!term ||
        c.title.toLowerCase().includes(term) ||
        worldInfo(c.world).toLowerCase().includes(term) ||
        describe(c.character).toLowerCase().includes(term) ||
        c.content.toLowerCase().includes(term)),
  );
  if (kind === "时间线") results.sort(compareEvents);
  return results;
}
export function shiftCard(cards: Card[], card: Card, step: -1 | 1) {
  const i = cards.indexOf(card);
  if (i < 0 || card.removed || card.kind === "时间线") return;
  for (let j = i + step; cards[j]; j += step) {
    if (cards[j].kind !== card.kind || cards[j].removed) continue;
    [cards[i], cards[j]] = [cards[j], cards[i]];
    return;
  }
}

export function tagOf(text: string) {
  return text.match(/(?:^|\s)#([^#\s]+)(?=\s|$)/u)?.[1] ?? "";
}
export function syncTags(cards: Card[]) {
  for (const c of cards)
    if (c.kind === "灵感") {
      const tag = tagOf(c.content);
      if (tag) c.tag = tag;
      else delete c.tag;
    }
}

// Display-only ordinal. Selection and persistence use the card itself.
export function cardLabels(cards: Card[]) {
  const names = new Map<string, number>();
  const title = (c: Card) => c.title || "未命名卡片";
  for (const c of cards) names.set(title(c), (names.get(title(c)) ?? 0) + 1);
  return new Map(
    cards.map((c, i) => {
      const name = title(c);
      if (names.get(name) === 1) return [c, name];
      const hint =
        c.world?.group || c.character?.group || c.character?.aliases?.[0];
      return [
        c,
        name + " · " + c.kind + " " + (i + 1) + (hint ? " · " + hint : ""),
      ];
    }),
  );
}

export function cardDetails(c: Card) {
  const metadata = Object.entries(eventFields).flatMap(([k, title]) => {
    const text = c.event?.[k as keyof typeof eventFields];
    return text ? [title + " · " + text] : [];
  });
  return [c.content, describe(c.character), worldInfo(c.world), ...metadata]
    .filter(Boolean)
    .join("\n");
}
