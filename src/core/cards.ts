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
        !kinds.includes(c.kind) ||
        typeof c.title !== "string" ||
        typeof c.content !== "string" ||
        typeof c.removed !== "boolean",
    )
  )
    throw Error("参考卡异常");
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
        c.content.toLowerCase().includes(term)),
  );
  if (kind === "时间线") results.sort((a, b) => a.title.localeCompare(b.title));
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
