import { computed, signal } from "nsh";
import type { Session } from "./session";
import type { LoreEditor, ActorDraft } from "./writingLore";
import type { Card } from "../core/cards";
import { loreGroup, removeLore } from "../core/writingLore";
import {
  actorAt,
  actorCurve,
  actorEdges,
  actorEdgeStamp,
  actorFrame,
  initialActorFrame,
  resizeActorFrame,
  actorHeight,
  actorNodes,
  actorPosition,
  actorSides,
  actorWidth,
  addActor,
  connectActors,
  currentEdge,
  editActorEdge,
  eraseActorEdge,
  moveActor,
  type ActorEdge,
} from "../core/characterCanvas";
import {
  project,
  unproject,
  zoomAt,
  type Camera,
  type Frame,
  type Point,
  type Port,
} from "../core/storyCanvas";

type Menu = Point & { node?: Card; edge?: ActorEdge; from?: Card };
type Question = { label: string; detail: string; run: () => void };
type Drag = Point & { index: number; side: Port | "move" };
export function createCharacterCanvas(session: Session, s: LoreEditor) {
  const book = s.book;
  const size = signal({ width: 0, height: 0 }),
    camera = signal<Camera | undefined>(undefined);
  const full = signal(false),
    picked = signal<Card | null>(null),
    source = signal<Card | null>(null);
  const menu = signal<Menu | null>(null),
    question = signal<Question | null>(null);
  const editing = s.graphDraft,
    message = signal("");
  const drag = signal<Drag | null>(null);
  const available = () =>
    session.ready() && session.b() === book && !session.failed();
  // Typing in the manuscript invalidates the session record as well. A stable
  // actor list keeps every native handle in place during unrelated edits.
  let previous: Card[] = [],
    snapshots: string[] = [],
    revision = 0;
  const cards = computed(() => {
    const next =
      session.b() !== book
        ? []
        : book.cards.filter(
            (c) =>
              c.kind === "角色" &&
              !c.removed &&
              session.provenance.allowed(book, c),
          );
    const values = next.map((c) =>
      JSON.stringify([
        c.title,
        c.character?.role,
        c.node,
        c.canvasPosition,
        c.links,
        c.material?.relations,
      ]),
    );
    if (
      next.length === previous.length &&
      next.every((c, i) => c === previous[i] && values[i] === snapshots[i])
    )
      return previous;
    snapshots = values;
    previous = next;
    revision++;
    return next;
  });
  const excluded = computed(
    () =>
      session.b() === book &&
      book.cards.some(
        (c) =>
          c.kind === "角色" &&
          !c.removed &&
          !session.provenance.allowed(book, c),
      ),
  );
  const nodes = computed(() => actorNodes(cards()));
  const edges = computed(() => actorEdges(cards()));
  const frame = computed(() =>
    camera()
      ? actorFrame(nodes(), size().width, size().height, camera())
      : initialActorFrame(nodes(), size().width, size().height),
  );
  const positions = computed(() =>
    nodes().map((n) => ({ ...n, ...project(frame(), n) })),
  );
  const moving = computed(() => (drag()?.side === "move" ? drag() : null));
  const visible = computed(() => {
    const f = frame();
    return positions().filter(
      (n) =>
        n.x > -actorWidth * f.scale - 16 &&
        n.x < f.width + 16 &&
        n.y > -actorHeight * f.scale - 16 &&
        n.y < f.height + 16,
    );
  });
  const paths = computed(() => {
    const map = new Map(positions().map((n) => [n.card, n]));
    const preview = moving(),
      start = preview && positions()[preview.index];
    if (preview && start)
      map.set(start.card, { ...start, x: preview.x, y: preview.y });
    return edges().map((edge) => ({
      edge,
      curve: actorCurve(map.get(edge.from)!, map.get(edge.to)!, frame().scale),
    }));
  });
  function setSize(width: number, height: number) {
    if (
      width > 0 &&
      height > 0 &&
      (width !== size().width || height !== size().height)
    ) {
      if (size().width && size().height && camera()) {
        const f = resizeActorFrame(frame(), width, height);
        const shown = nodes().some((n) => {
          const point = project(f, n);
          return (
            point.x < width &&
            point.y < height &&
            point.x + actorWidth * f.scale > 0 &&
            point.y + actorHeight * f.scale > 0
          );
        });
        camera.set(shown || !nodes().length ? f : undefined);
      }
      size.set({ width, height });
    }
  }
  function pan(f: Frame, dx: number, dy: number) {
    camera.set({
      x: f.x - dx / f.scale,
      y: f.y - dy / f.scale,
      scale: f.scale,
    });
  }
  function zoom(scale: number, point?: Point) {
    camera.set(zoomAt(frame(), scale, point));
  }
  function fit() {
    camera.set(
      actorFrame(
        nodes(),
        size().width,
        size().height,
        undefined,
        full() ? 1 : 0.78,
      ),
    );
  }
  function fullscreen() {
    if (s.composing()) return;
    menu.set(null);
    drag.set(null);
    camera.set(frame());
    full.set(!full());
  }
  function warn(text: string) {
    message.set(text);
    return false;
  }
  function run(action: () => void) {
    if (!available()) return warn("作品状态已变化，请先核对保存状态");
    try {
      session.edit(action);
      return true;
    } catch (error) {
      return warn(error instanceof Error ? error.message : "操作失败");
    }
  }
  function arrange() {
    if (!cards().length) return;
    if (
      run(() => {
        cards().forEach((card, i) => {
          card.canvasPosition = actorPosition(i, cards().length);
        });
      })
    ) {
      camera.set(undefined);
      message.set("已按圆环重新排布");
    }
  }
  function dirty() {
    const d = editing();
    return (
      !!d &&
      (d.label !== d.edge.link.label ||
        d.reverse !== d.edge.reverse?.label ||
        d.type !== d.edge.type)
    );
  }
  function flush() {
    if (s.composing()) return false;
    return !dirty() || warn("关系尚未保存，请先保存或取消");
  }
  function clear() {
    picked.set(null);
    source.set(null);
    editing.set(null);
    menu.set(null);
    message.set("");
  }
  function dismiss() {
    if (s.composing()) return;
    if (!dirty()) return clear();
    question.set({
      label: "放弃修改",
      detail: "放弃未保存的关系修改？",
      run: clear,
    });
  }
  function draft(edge: ActorEdge) {
    clear();
    editing.set({
      edge,
      stamp: actorEdgeStamp(edge),
      type: edge.type,
      label: edge.link.label,
      reverse: edge.reverse?.label,
    });
  }
  function open(edge: ActorEdge) {
    if (flush()) draft(edge);
  }
  function valid(d: ActorDraft) {
    return (
      (cards().includes(d.edge.from) &&
        cards().includes(d.edge.to) &&
        currentEdge(book, d.edge, d.stamp)) ||
      warn("关系已变更，未覆盖，请重新打开")
    );
  }
  function save() {
    const d = editing();
    if (!d || s.composing() || !valid(d)) return;
    if (
      run(() =>
        editActorEdge(book, d.edge, d.stamp, d.type, d.label, d.reverse),
      )
    ) {
      clear();
      message.set("关系已保存");
    }
  }
  function remove(edge: ActorEdge) {
    const stamp =
      editing()?.edge.link === edge.link
        ? editing()!.stamp
        : actorEdgeStamp(edge);
    const erase = () => {
      if (!cards().includes(edge.from) || !cards().includes(edge.to))
        return warn("角色已变更，请重新核对");
      if (run(() => eraseActorEdge(book, edge, stamp))) {
        clear();
        message.set("关系已删除");
      }
    };
    question.set({
      label: "删除",
      detail:
        "确定删除「" +
        edge.from.title +
        "」和「" +
        edge.to.title +
        "」之间的连线吗？" +
        (edge.reverse ? "旧版双向标签也会移除。" : ""),
      run: erase,
    });
  }
  function removeNode(card: Card) {
    const snapshot = () =>
      JSON.stringify([
        card,
        edges()
          .filter((e) => e.from === card || e.to === card)
          .map(actorEdgeStamp),
      ]);
    const before = snapshot();
    question.set({
      label: "删除",
      detail:
        "确定删除「" +
        (card.title || "未命名") +
        "」吗？关联连线也会移出画布。可在素材回收站恢复。",
      run: () => {
        if (!cards().includes(card) || snapshot() !== before)
          return warn("角色或关系已变化，请重新核对");
        if (run(() => removeLore(book, card))) {
          clear();
          camera.set(undefined);
          message.set("角色已移至回收站");
        }
      },
    });
  }
  function profile(card: Card) {
    if (!cards().includes(card) || !flush()) return;
    s.query.set("");
    const group = loreGroup(book, "角色", card);
    s.collapsed.set(s.collapsed().filter((key) => key !== group.key));
    s.pick(card);
    s.graph.set(false);
  }
  function create(point: Point, from?: Card) {
    if (!flush() || (from && !cards().includes(from))) return;
    const view = frame();
    run(() => {
      const card = addActor(book, unproject(view, point));
      camera.set(view);
      clear();
      picked.set(card);
      if (from) draft(connectActors(book, from, card));
    });
  }
  function link(from: Card, to: Card) {
    if (!flush() || !cards().includes(from) || !cards().includes(to)) return;
    source.set(null);
    run(() => draft(connectActors(book, from, to)));
  }
  function choose(card: Card) {
    if (!flush()) return;
    const start = source();
    clear();
    if (start) link(start, card);
    else picked.set(card);
  }
  function begin(card: Card) {
    if (!flush()) return;
    if (source() && source() !== card) return link(source()!, card);
    const cancel = source() === card;
    clear();
    if (!cancel) {
      source.set(card);
      picked.set(card);
    }
  }
  function context(at: Menu) {
    if (!flush()) return;
    clear();
    menu.set(at);
    picked.set(at.node ?? null);
  }
  const token = (index: number, side: Drag["side"] = "move") => {
    cards();
    return ["actor", book.localBookId, revision, index, side].join("/");
  };
  let grab: (Point & { index: number }) | undefined;
  function grabAt(index: number, x: number, y: number) {
    grab = { index, x, y };
  }
  function read(value: unknown, p: Point): Drag | null {
    if (typeof value !== "string") return null;
    const parts = value.split("/"),
      index = Number(parts[3]),
      side = parts[4] as Drag["side"];
    if (
      (side !== "move" && !actorSides.includes(side)) ||
      !cards()[index] ||
      token(index, side) !== value
    )
      return null;
    const offset = side === "move" && index === grab?.index ? grab : undefined;
    return {
      index,
      side,
      x:
        p.x -
        (offset?.x ?? (side === "move" ? (actorWidth * frame().scale) / 2 : 0)),
      y:
        p.y -
        (offset?.y ??
          (side === "move" ? (actorHeight * frame().scale) / 2 : 0)),
    };
  }
  const target = (pos: Point) => actorAt(positions(), pos, frame().scale)?.card;
  const hoverTarget = computed(() => {
    const d = drag();
    return d && d.side !== "move" ? target(d) : undefined;
  });
  function drop(value: unknown, point: Point) {
    const d = read(value, point);
    drag.set(null);
    grab = undefined;
    if (!d || !flush()) return;
    const from = cards()[d.index];
    if (d.side === "move") {
      const v = frame();
      camera.set(v);
      // The native layout rounds the card origin to a physical point before
      // reporting its local grab offset. Restore the fractional part so a
      // vertical drag cannot also nudge the card sideways.
      const at = positions()[d.index];
      const point = {
        x: d.x + at.x - Math.round(at.x),
        y: d.y + at.y - Math.round(at.y),
      };
      if (run(() => moveActor(book, from, unproject(v, point)))) {
        clear();
        picked.set(from);
      }
      return;
    }
    const to = target(d);
    if (to) {
      if (to !== from) link(from, to);
    } else context({ x: d.x, y: d.y, from });
  }
  return {
    size,
    frame,
    positions,
    visible,
    paths,
    excluded,
    setSize,
    pan,
    zoom,
    fit,
    full,
    fullscreen,
    arrange,
    picked,
    source,
    menu,
    question,
    editing,
    message,
    dirty,
    flush,
    dismiss,
    open,
    save,
    remove,
    removeNode,
    profile,
    create,
    choose,
    begin,
    context,
    token,
    drag,
    moving,
    grabAt,
    dragging: (value: unknown, pos: Point) => drag.set(read(value, pos)),
    hoverTarget,
    drop,
  };
}
export type CharacterCanvasState = ReturnType<typeof createCharacterCanvas>;
