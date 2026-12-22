import type { Card } from "./cards.ts";
import { connect, linked } from "./relations.ts";
import type { Camera, Frame, Point, Port } from "./storyCanvas.ts";
import { loreForm, loose, writeLore, type LoreBook } from "./writingLore.ts";

// The upstream node is 150 × 60 minimum. With its two text lines, padding and
// borders, the measured card is 68 points high. Creation uses the nominal size.
export const actorWidth = 150,
  actorHeight = 68;
const nominalHeight = 60;
export const actorPorts = {
  top: { x: 75, y: 0 },
  right: { x: 150, y: actorHeight / 2 },
  bottom: { x: 75, y: actorHeight },
  left: { x: 0, y: actorHeight / 2 },
};
export const relationLabels = {
  family: "亲情",
  love: "爱情",
  friend: "友情",
  enemy: "敌对",
  other: "其他",
};
export type RelationType = keyof typeof relationLabels;
export const relationKinds = Object.keys(relationLabels) as RelationType[];
export const actorSides = Object.keys(actorPorts) as Port[];

export function actorPosition(index: number, total: number): Point {
  const radius = Math.max(180, total * 34);
  const angle = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2;
  return {
    x: Math.round(radius + 60 + radius * Math.cos(angle)),
    y: Math.round(radius + 40 + radius * Math.sin(angle)),
  };
}
export function actorNodes(cards: Card[]) {
  const actors = cards.filter((card) => card.kind === "角色" && !card.removed);
  return actors.map((card, index) => ({
    card,
    index,
    ...(card.canvasPosition ?? actorPosition(index, actors.length)),
  }));
}
export function actorFrame(
  nodes: Point[],
  width: number,
  height: number,
  camera?: Camera,
  fitMax?: number,
): Frame {
  if (camera) return { ...camera, width, height };
  if (!nodes.length)
    return { x: width / 2, y: height / 2, scale: 1, width, height };
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const p of nodes) {
    left = Math.min(left, p.x);
    top = Math.min(top, p.y);
    right = Math.max(right, p.x + actorWidth);
    bottom = Math.max(bottom, p.y + actorHeight);
  }
  // Vue Flow's initial fit uses 10% padding, its explicit fit action uses 15%.
  const padding = fitMax === undefined ? 0.1 : 0.15;
  const available = (size: number) =>
    size - 2 * Math.floor((size - size / (1 + padding)) / 2);
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width,
    height,
    scale: Math.max(
      0.4,
      Math.min(
        fitMax ?? 1.8,
        available(width) / (right - left),
        available(height) / (bottom - top),
      ),
    ),
  };
}
// The inline reference pane first lays out in its compact footprint. A larger
// viewport exposes more paper to the right and below without changing zoom.
export function initialActorFrame(
  nodes: Point[],
  width: number,
  height: number,
): Frame {
  if (width > 800 || !nodes.length) return actorFrame(nodes, width, height);
  const compactWidth = Math.min(width, 320);
  const fit = actorFrame(nodes, compactWidth, height);
  let top = Infinity,
    bottom = -Infinity;
  for (const n of nodes) {
    top = Math.min(top, n.y);
    bottom = Math.max(bottom, n.y + actorHeight);
  }
  const compactHeight = Math.min(
    height,
    Math.max(270, (bottom - top) * fit.scale + 28),
  );
  return resizeActorFrame({ ...fit, height: compactHeight }, width, height);
}
export function resizeActorFrame(
  f: Frame,
  width: number,
  height: number,
): Frame {
  return {
    ...f,
    x: f.x + (width - f.width) / (2 * f.scale),
    y: f.y + (height - f.height) / (2 * f.scale),
    width,
    height,
  };
}
export function actorPort(node: Point, side: Port, scale: number) {
  const offset = actorPorts[side];
  return { x: node.x + offset.x * scale, y: node.y + offset.y * scale };
}
export function actorAt<T extends Point>(nodes: T[], p: Point, scale: number) {
  const direct = nodes.findLast(
    (n) =>
      p.x >= n.x &&
      p.y >= n.y &&
      p.x <= n.x + actorWidth * scale &&
      p.y <= n.y + actorHeight * scale,
  );
  if (direct) return direct;
  let best: T | undefined,
    distance = 30;
  for (const n of nodes)
    for (const side of actorSides) {
      const port = actorPort(n, side, scale);
      const d = Math.hypot(p.x - port.x, p.y - port.y);
      if (d < distance) {
        best = n;
        distance = d;
      }
    }
  return best;
}
export function actorCurve(from: Point, to: Point, scale: number) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    horizontal = Math.abs(dx) >= Math.abs(dy);
  const a = actorPort(
    from,
    horizontal ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top",
    scale,
  );
  const b = actorPort(
    to,
    horizontal ? (dx >= 0 ? "left" : "right") : dy >= 0 ? "top" : "bottom",
    scale,
  );
  // Vue Flow measures handles from their outer rim.
  const rim = 6 * scale * (horizontal ? (dx >= 0 ? 1 : -1) : dy >= 0 ? 1 : -1);
  if (horizontal) {
    a.x += rim;
    b.x -= rim;
  } else {
    a.y += rim;
    b.y -= rim;
  }
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const gap = horizontal
    ? Math.abs(dx) - actorWidth * scale
    : Math.abs(dy) - actorHeight * scale;
  const span = gap - 12 * scale;
  const offset = span >= 0 ? span / 2 : 6.25 * Math.sqrt(-span * scale);
  const x = horizontal ? (dx >= 0 ? offset : -offset) : 0,
    y = horizontal ? 0 : dy >= 0 ? offset : -offset;
  return {
    a,
    b,
    mid,
    u: { x: a.x + x, y: a.y + y },
    v: { x: b.x - x, y: b.y - y },
  };
}

export function isActor(owner: LoreBook, card: Card) {
  return card.kind === "角色" && !card.removed && owner.cards.includes(card);
}
export function moveActor(owner: LoreBook, card: Card, point: Point) {
  if (!isActor(owner, card)) return false;
  const x = Math.round(point.x),
    y = Math.round(point.y);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return false;
  card.canvasPosition = { x, y };
  return true;
}
export function addActor(owner: LoreBook, center: Point) {
  const x = Math.max(10, Math.round(center.x - actorWidth / 2)),
    y = Math.max(10, Math.round(center.y - nominalHeight / 2));
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y))
    throw Error("画布坐标无效");
  const card = writeLore(
    owner,
    "角色",
    undefined,
    { ...loreForm(owner, "角色"), title: "新角色" },
    loose,
  );
  card.canvasPosition = { x, y };
  return card;
}

type Link = NonNullable<Card["links"]>[number];
export type ActorEdge = {
  from: Card;
  to: Card;
  link: Link;
  reverse?: Link;
  type: string;
};
export function actorEdges(cards: Card[]) {
  const nodes = new Map(
    cards
      .filter((c) => !c.removed && c.kind === "角色" && c.node !== undefined)
      .map((c) => [c.node, c]),
  );
  const pairs = new Map<string, ActorEdge>();
  for (const from of nodes.values())
    for (const link of from.links ?? []) {
      const to = nodes.get(link.to);
      if (!to || from === to) continue;
      const key =
        from.node! < link.to
          ? from.node + "/" + link.to
          : link.to + "/" + from.node;
      const meta = from.material?.relations?.find((r) => r.to === link.to);
      const other = pairs.get(key);
      // A legacy two-way relationship has two labels, but still one native edge.
      if (other && link.materialId == null && meta?.id == null) {
        other.reverse = link;
        continue;
      }
      pairs.set(key, {
        from,
        to,
        link,
        reverse: other?.link,
        type: link.relationType ?? meta?.type ?? "other",
      });
    }
  return [...pairs.values()];
}
export function connectActors(
  owner: LoreBook,
  from: Card,
  to: Card,
): ActorEdge {
  if (!isActor(owner, from) || !isActor(owner, to))
    throw Error("角色不存在或已删除");
  if (from === to) throw Error("不能给同一个角色连自己");
  if (linked(from, to) || linked(to, from))
    throw Error("这两个角色已有连线，点击连线可编辑");
  connect(owner.cards, from, to, "");
  const link = linked(from, to)!;
  link.label = "";
  link.relationType = "other";
  return { from, to, link, type: "other" };
}
export function actorEdgeStamp(e: ActorEdge) {
  return JSON.stringify([
    e.from.node,
    e.to.node,
    e.from.title,
    e.to.title,
    e.link,
    e.reverse,
    e.from.material?.relations?.find((r) => r.to === e.to.node),
    e.to.material?.relations?.find((r) => r.to === e.from.node),
  ]);
}
export function currentEdge(owner: LoreBook, e: ActorEdge, before: string) {
  return (
    isActor(owner, e.from) &&
    isActor(owner, e.to) &&
    linked(e.from, e.to) === e.link &&
    linked(e.to, e.from) === e.reverse &&
    actorEdgeStamp(e) === before
  );
}
export function editActorEdge(
  owner: LoreBook,
  e: ActorEdge,
  before: string,
  type: string,
  label: string,
  reverse?: string,
) {
  if (!currentEdge(owner, e, before))
    throw Error("关系已变更，未覆盖，请重新打开");
  if (type !== e.type && !Object.hasOwn(relationLabels, type))
    throw Error("未知关系类型");
  if (
    (label !== e.link.label && label.length > 12) ||
    (reverse !== undefined &&
      reverse !== e.reverse?.label &&
      reverse.length > 12)
  )
    throw Error("关系标签最多 12 个字符");
  const meta = e.from.material?.relations?.find((r) => r.to === e.to.node);
  if (meta) meta.type = type;
  e.link.relationType = type;
  if (label !== e.link.label) e.link.label = label.trim();
  if (e.reverse && reverse !== undefined && reverse !== e.reverse.label)
    e.reverse.label = reverse.trim();
}
export function eraseActorEdge(owner: LoreBook, e: ActorEdge, before: string) {
  if (!currentEdge(owner, e, before))
    throw Error("关系已变更，未删除，请重新核对");
  const remove = (a: Card, b: Card) => {
    if (a.links) a.links = a.links.filter((link) => link.to !== b.node);
    if (a.material?.relations)
      a.material.relations = a.material.relations.filter(
        (link) => link.to !== b.node,
      );
  };
  remove(e.from, e.to);
  remove(e.to, e.from);
}
