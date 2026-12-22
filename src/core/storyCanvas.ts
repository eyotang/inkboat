// World coordinates are saved with the book. The viewport is transient.
export type Point = { x: number; y: number };
export type Camera = Point & { scale: number };
export type Frame = Camera & { width: number; height: number };
export const nodeWidth = 180,
  nodeHeight = 130;
export const ports = {
  top: { x: 90, y: 0 },
  right: { x: 180, y: 65 },
  bottom: { x: 90, y: 130 },
  left: { x: 0, y: 65 },
};
export type Port = keyof typeof ports;
const clampScale = (n: number) => Math.min(1.8, Math.max(0.4, n));
type Location = { positionX?: number; positionY?: number };
export function storyFrame(
  nodes: Location[],
  width: number,
  height: number,
  camera?: Camera,
  max = 1,
) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const n of nodes) {
    const x = n.positionX ?? 0,
      y = n.positionY ?? 0;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + nodeWidth);
    bottom = Math.max(bottom, y + nodeHeight);
  }
  const cx = nodes.length ? (left + right) / 2 : 0;
  const cy = nodes.length ? (top + bottom) / 2 : 0;
  const w = nodes.length ? right - left : nodeWidth;
  const h = nodes.length ? bottom - top : nodeHeight;
  const fit = clampScale(
    Math.min(max, width / (w * 1.22), height / (h * 1.22)),
  );
  const viewport: Frame = {
    ...(camera ?? { x: cx, y: cy, scale: fit }),
    width,
    height,
  };
  const miniature: Frame = {
    x: cx,
    y: cy,
    width: 120,
    height: 84,
    scale: Math.min(100 / w, 64 / h),
  };
  return { viewport, miniature };
}
export function project(f: Frame, p: Point): Point {
  return {
    x: (p.x - f.x) * f.scale + f.width / 2,
    y: (p.y - f.y) * f.scale + f.height / 2,
  };
}
export function unproject(f: Frame, p: Point): Point {
  return {
    x: f.x + (p.x - f.width / 2) / f.scale,
    y: f.y + (p.y - f.height / 2) / f.scale,
  };
}
export function zoomAt(
  f: Frame,
  scale: number,
  p: Point = { x: f.width / 2, y: f.height / 2 },
): Camera {
  const u = unproject(f, p);
  const next = clampScale(Math.round(scale * 100) / 100);
  return {
    x: u.x - (p.x - f.width / 2) / next,
    y: u.y - (p.y - f.height / 2) / next,
    scale: next,
  };
}
export function portAt(p: Point, port: Port, scale: number) {
  return { x: p.x + ports[port].x * scale, y: p.y + ports[port].y * scale };
}
export function nodeAt<T extends Point>(nodes: T[], pos: Point, scale: number) {
  // Include the port's outer half, without treating the complete gap as a target.
  return nodes.findLast(
    (n) =>
      pos.x >= n.x - 8 &&
      pos.x <= n.x + nodeWidth * scale + 8 &&
      pos.y >= n.y - 8 &&
      pos.y <= n.y + nodeHeight * scale + 8,
  );
}
export function storyCurve(from: Point, to: Point, scale: number, offset = 0) {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const a = portAt(
    from,
    horizontal ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top",
    scale,
  );
  const b = portAt(
    to,
    horizontal ? (dx >= 0 ? "left" : "right") : dy >= 0 ? "top" : "bottom",
    scale,
  );
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const u = horizontal
    ? { x: mid.x, y: a.y + offset }
    : { x: a.x + offset, y: mid.y };
  const v = horizontal
    ? { x: mid.x, y: b.y + offset }
    : { x: b.x + offset, y: mid.y };
  return {
    a,
    b,
    u,
    v,
    mid: horizontal
      ? { x: mid.x, y: mid.y + offset * 0.75 }
      : { x: mid.x + offset * 0.75, y: mid.y },
  };
}
export type Curve = ReturnType<typeof storyCurve>;
export function nearCurve({ a, b, u, v }: Curve, p: Point) {
  let previous = a;
  for (let i = 1; i <= 24; i++) {
    const t = i / 24,
      s = 1 - t;
    const sample = (k: keyof Point) =>
      s * s * s * a[k] +
      3 * t * s * s * u[k] +
      3 * t * t * s * v[k] +
      t * t * t * b[k];
    const x = sample("x"),
      y = sample("y");
    const dx = x - previous.x,
      dy = y - previous.y;
    const ratio = Math.max(
      0,
      Math.min(
        1,
        ((p.x - previous.x) * dx + (p.y - previous.y) * dy) /
          (dx * dx + dy * dy || 1),
      ),
    );
    if (
      Math.hypot(
        previous.x + dx * ratio - p.x,
        previous.y + dy * ratio - p.y,
      ) <= 7
    )
      return true;
    previous = { x, y };
  }
  return false;
}
