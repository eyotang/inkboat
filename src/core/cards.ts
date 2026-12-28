import { validMedia, type SparkMedia } from "./sparkMedia.ts";
import { eventFields } from "./dates.ts";
import { referenceProjection } from "./referenceTreeHtml.ts";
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
export type MaterialMeta = {
  groupId?:string|null;
  relations?:{to:number;id?:number;type?:string}[];
  parentId?:string|null;
  relatedChapterIds?:string[];
  chapterId?:string|null;
  characterIds?:string[];
  settingIds?:string[];
  conflictLevel?:number;
  timeOrder?:number;
  lineType?:string;
  plainHtml?:boolean;
};
function validMeta(m:MaterialMeta){
  const id=(s:unknown)=>typeof s==="string"&&!!s.trim();
  return !!m&&typeof m==="object"&&!Array.isArray(m)&&
    [m.parentId,m.chapterId,m.groupId].every(v=>v==null||id(v))&&
    [m.relatedChapterIds,m.characterIds,m.settingIds].every(v=>v===undefined||(Array.isArray(v)&&v.every(id)))&&
    (m.lineType===undefined||typeof m.lineType==="string")&&
    (m.conflictLevel===undefined||Number.isFinite(m.conflictLevel))&&
    (m.timeOrder===undefined||Number.isFinite(m.timeOrder))&&
    (m.relations===undefined||Array.isArray(m.relations)&&m.relations.every(r=>r&&Number.isSafeInteger(r.to)&&(r.id===undefined||Number.isSafeInteger(r.id))&&(r.type===undefined||typeof r.type==="string")))&&
    (m.plainHtml===undefined||typeof m.plainHtml==="boolean");
}
export type Card = {
  canvasPosition?: { x: number; y: number };
  materialId?:number;
  material?:MaterialMeta;
  storyKey?: string;
  world?: World;
  character?: Profile;
  referenceId?: number;
  reviewedGroup?:string;
  event?: EventFields;
  tag?: string;
  // Only needed when a separate tag coincides with the inline cache.
  sparkTagIndependent?: true;
  syncJot?: boolean;
  pinned?: boolean;
  sparkMedia?: SparkMedia;
  sparkUpdated?: number;
  // Only a confirmed, per-note library share grants reuse in other books.
  sparkShared?: true;
  // A private note and its confirmed copy share a random link, never a content key.
  sparkLink?: string;
  sparkSourceBook?: number;
  sparkWithdrawn?: true;
  sparkOrigin?: {source:string;batch:string;id:number};
  node?: number;
  links?: { to: number; label: string; materialId?:number; relationType?:string }[];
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
        (c.canvasPosition !== undefined &&
          (c.kind !== "角色" || !c.canvasPosition ||
            !Number.isSafeInteger(c.canvasPosition.x) ||
            !Number.isSafeInteger(c.canvasPosition.y))) ||
        (c.materialId!==undefined&&!Number.isSafeInteger(c.materialId))||
        (c.material!==undefined&&!validMeta(c.material))||
        (c.sparkTagIndependent !== undefined &&
          (c.kind !== "灵感" || c.sparkTagIndependent !== true ||
            typeof c.tag !== "string" || !c.tag.trim())) ||
        (c.pinned !== undefined &&
          (typeof c.pinned !== "boolean" || c.kind !== "灵感")) ||
        (c.sparkShared !== undefined &&
          (c.sparkShared !== true || c.kind !== "灵感" || c.sparkWithdrawn || c.sparkOrigin)) ||
        (c.sparkWithdrawn !== undefined &&
          (c.sparkWithdrawn !== true || !c.removed || !c.sparkOrigin ||
           c.title !== "" || c.content !== "" || c.sparkMedia || c.tag)) ||
        (c.sparkOrigin !== undefined &&
          (c.kind!=="灵感" || !c.sparkOrigin || typeof c.sparkOrigin.source!=="string" ||
           !/^[0-9a-f]{64}$/.test(c.sparkOrigin.source) ||
           typeof c.sparkOrigin.batch!=="string" || !Number.isSafeInteger(c.sparkOrigin.id))) ||
        (c.sparkMedia !== undefined && (c.kind !== "灵感" || !validMedia(c.sparkMedia))) ||
        (c.sparkUpdated !== undefined &&
          (c.kind !== "灵感" || !Number.isSafeInteger(c.sparkUpdated) ||
            c.sparkUpdated < 0 || c.sparkUpdated > 8640000000000000)) ||
        (c.syncJot !== undefined &&
          (typeof c.syncJot !== "boolean" || c.kind !== "灵感")) ||
        (c.referenceId !== undefined &&
          (!["角色", "时间线", "设定","大纲","词库"].includes(c.kind) ||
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
        (l.materialId!==undefined&&!Number.isSafeInteger(l.materialId))||
        (l.relationType!==undefined&&typeof l.relationType!=="string")||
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
        (c.kind === "灵感" && matchesNoteTag(c, term)) ||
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
// A legacy matching value without provenance is the first hashtag cache.
// Only a known independent label can opt in to retaining both sources.
export function independentTag(card: Card) {
  const tag = typeof card.tag === "string" ? card.tag : "";
  return tag.trim() && (card.sparkTagIndependent || tag !== tagOf(card.content))
    ? tag : "";
}
export function setIndependentTag(card: Card, label: string) {
  const inline = tagOf(card.content);
  if (label || inline) card.tag = label || inline;
  else delete card.tag;
  if (label && label === inline) card.sparkTagIndependent = true;
  else delete card.sparkTagIndependent;
}
export function updateNoteText(card: Card, value: string) {
  const label = independentTag(card);
  card.content = value;
  setIndependentTag(card, label);
}
export function noteTags(card: Card) {
  const inline = tagOf(card.content);
  const stored = independentTag(card);
  return stored && inline && stored !== inline ? [stored, inline] : [stored || inline];
}
export function matchesNoteTag(card: Card, needle: string) {
  const tag = independentTag(card);
  return !!tag && ("#" + tag).toLowerCase().includes(needle);
}
export function syncTags(cards: Card[]) {
  for (const c of cards)
    if (c.kind === "灵感") {
      const tag = independentTag(c) || tagOf(c.content);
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

export const cardText = (c: Card) =>
  c.kind === "大纲" || c.kind === "设定" ? referenceProjection(c.content) : c.content;
export function cardDetails(c: Card) {
  const metadata = Object.entries(eventFields).flatMap(([k, title]) => {
    const text = c.event?.[k as keyof typeof eventFields];
    return text ? [title + " · " + text] : [];
  });
  return [cardText(c), describe(c.character), worldInfo(c.world), ...metadata]
    .filter(Boolean)
    .join("\n");
}
