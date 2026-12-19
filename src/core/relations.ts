import type { Card } from "./cards.ts";
export function candidates(cards: Card[], a: Card) {
  return cards.filter((c) => !c.removed && c !== a && c.kind === a.kind);
}
export function linked(a: Card, b: Card) {
  return a.links?.find((x) => x.to === b.node);
}
export function connect(cards: Card[], a: Card, b: Card, label: string) {
  if (
    !cards.includes(a) ||
    a.removed ||
    !candidates(cards, a).includes(b) ||
    linked(a, b)
  )
    return;
  const used = new Set(cards.map((x) => x.node));
  let next = 1;
  function id() {
    while (used.has(next)) next++;
    return next++;
  }
  a.node ??= id();
  b.node ??= id();
  a.links ??= [];
  a.links.push({ to: b.node, label: label.trim() || "关联" });
}
export function diagram(cards: Card[]) {
  const coords = (i: number) => ({
    x: i % 2 ? 0.76 : 0.24,
    y: 28 + Math.floor(i / 2) * 84,
  });
  const positions = new Map(cards.map((c, i) => [c.node, coords(i)]));
  const edges = cards.flatMap((c, i) =>
    (c.links ?? []).flatMap((l) => {
      const to = positions.get(l.to);
      return to ? [{ from: coords(i), to, label: l.label }] : [];
    }),
  );
  return { height: Math.ceil(cards.length / 2) * 84, edges };
}
export function needsRoleNotice(cards: Card[]) {
  const actors = cards.filter((c) => c.kind === "角色");
  const nodes = new Map(actors.map((c) => [c.node, c]));
  return actors.some(
    (c) =>
      c.removed ||
      c.links?.some((link) =>
        nodes.get(link.to)?.links?.some((back) => back.to === c.node),
      ),
  );
}
