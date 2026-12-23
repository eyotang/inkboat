import { interfaceFont } from "../ui/typography";
import { Canvas, Text, View, signal, computed } from "nsh";
import { Button } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import { BookIcon } from "./BookArt";
import {
  matches,
  nodeTypes,
  nodeRelations,
  type NodeEdge,
  type StoryNode,
} from "../core/stories";
import {
  nearCurve,
  nodeAt,
  portAt,
  ports,
  project,
  unproject,
  type Frame,
  type Point,
  type Port,
} from "../core/storyCanvas";
import type { StoryState } from "../state/stories";

type Props = { m: StoryState };
type Menu = Point & { node?: StoryNode; edge?: NodeEdge; from?: number };
type Drag = Point & { id: number; side: Port | "move" };
const sides = Object.keys(ports) as Port[];
const accent = () => (dark() ? "#e29670" : "#934531");
const ink = " text-[#352d26] dark:text-[#f8f3ea]";
const muted = " text-[#6d6257] dark:text-[#cbc2b5]";
const label = (types: Record<string, string>, key?: string) =>
  key && Object.hasOwn(types, key) ? types[key] : key;
function MiniMap(p: Props) {
  const m = p.m;
  const pinned = signal<{ left: number; top: number } | null>(null);
  function position() {
    const { cards, viewport, scale } = m.view();
    const right = viewport.width - 132,
      bottom = viewport.height - 96;
    const corners = [
      { left: right, top: bottom },
      { left: 12, top: bottom },
      { left: right, top: 12 },
      { left: 12, top: 12 },
    ];
    return (
      corners.find(
        ({ left, top }) =>
          !cards.some(
            (c) =>
              c.x + 180 * scale + 8 > left &&
              c.x - 8 < left + 120 &&
              c.y + 130 * scale + 8 > top &&
              c.y - 8 < top + 84,
          ),
      ) ?? corners[0]
    );
  }
  function center(x: number, y: number) {
    const { scale, miniature } = m.view();
    m.camera.set({ ...unproject(miniature, { x, y }), scale });
  }
  return (
    <Canvas
      testID="storyMinimap"
      accessibilityLabel="故事线小地图"
      class="absolute rounded-md border border-[#9e846353] bg-[#fffdf8] dark:bg-[#393732] overflow-hidden"
      style={{ width: 120, height: 84, ...(pinned() ?? position()) }}
      onTouchStart={(e) => {
        pinned.set(position());
        center(e.locationX, e.locationY);
      }}
      onTouchMove={(e) => center(e.locationX, e.locationY)}
      onTouchEnd={() => pinned.set(null)}
      onTouchCancel={() => pinned.set(null)}
      draw={(ctx) => {
        const { viewport, miniature: f, cards } = m.view();
        const corners = project(f, unproject(viewport, { x: 0, y: 0 }));
        const w = (viewport.width * f.scale) / viewport.scale,
          h = (viewport.height * f.scale) / viewport.scale;
        ctx.fillStyle = dark() ? "#ffffff0e" : "#634e3d0a";
        ctx.fillRect(0, 0, 120, 84);
        ctx.fillStyle = dark() ? "#191815" : "#ffffff";
        ctx.fillRect(corners.x, corners.y, w, h);
        ctx.fillStyle = dark() ? "#b1a38c" : "#c4b6a6";
        for (const card of cards) {
          const { x, y } = project(f, unproject(viewport, card));
          ctx.fillRect(
            x,
            y,
            Math.max(2, 180 * f.scale),
            Math.max(1.5, 130 * f.scale),
          );
        }
        ctx.strokeStyle = accent();
        ctx.lineWidth = 1.2;
        ctx.strokeRect(corners.x, corners.y, w, h);
      }}
    />
  );
}

function NodeCard(
  p: Props & {
    n: StoryNode;
    point: Point;
    selected: boolean;
    highlighted: boolean;
    connecting: boolean;
    choose: () => void;
    grab: (offset: Point) => void;
    menu: (point: Point) => void;
    select: () => void;
  },
) {
  const { n, m } = p;
  const scale = () => m.view().scale;
  const small = () => scale() < 0.68;
  const text = () => ({ fontSize: Math.max(10, 12 * scale()) });
  const w = () => 180 * scale(),
    h = () => 130 * scale();
  return (
    <View
      class="group absolute"
      style={{ left: p.point.x, top: p.point.y, width: w(), height: h() }}
    >
      <View
        class="flex-1"
        dragValue={m.token(n.id)}
        onTouchStart={(e) =>
          p.grab({ x: w() / 2 - e.locationX, y: h() / 2 - e.locationY })
        }
        onContextMenu={(e) =>
          p.menu({ x: p.point.x + e.position.x, y: p.point.y + e.position.y })
        }
      >
        <Button
          class={
            "flex-1 rounded-lg border overflow-hidden bg-[#fffdf8] dark:bg-[#312f29] shadow-sm hover:border-[#9b6044] " +
            (p.selected || p.highlighted
              ? "border-[#99412b] dark:border-[#e69b79]"
              : "border-[#99816750]") +
            feedback
          }
          testID={"storyNode-" + n.id}
          accessibilityLabel={"编辑节点 · " + n.title}
          onPress={p.choose}
        >
          <View
            style={{
              height: Math.max(2, 3 * scale()),
              backgroundColor: accent(),
            }}
          />
          <View
            class="flex-1"
            style={{
              padding: Math.max(5, 11 * scale()),
              gap: Math.max(1, 5 * scale()),
            }}
          >
            <View class="flex-row justify-between">
              <Text style={text()} class={muted}>
                {label(nodeTypes, n.nodeType) || "情节点"}
              </Text>
              {!small() ? (
                <Text style={text()} class={muted}>
                  {n.status === "draft"
                    ? "草稿"
                    : n.status === "closed"
                      ? "已完成"
                      : "进行中"}
                </Text>
              ) : null}
            </View>
            <Text
              class={"font-bold line-clamp-1" + ink}
              style={{
                fontFamily: interfaceFont,
                fontSize: Math.max(11, 15 * scale()),
              }}
            >
              {n.title}
            </Text>
            {!small() ? (
              <Text style={text()} class={"flex-1 line-clamp-2" + muted}>
                {n.summary || "暂无摘要"}
              </Text>
            ) : null}
            {scale() >= 0.58 ? (
              <View class="flex-row items-center gap-1">
                <Text class={"line-clamp-1 flex-1" + muted} style={text()}>
                  {n.chapterIds?.length
                    ? n.chapterIds
                        .map(m.chapterName)
                        .filter(Boolean)
                        .join("、") || "章节已移除"
                    : "章节未定"}
                </Text>
                {!small() ? (
                  <Text class={muted} style={text()}>
                    {
                      m
                        .graph()
                        .plotBindings.filter((b) =>
                          matches(b.storylineNodeId, n.id),
                        ).length
                    }
                    个绑定
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </Button>
      </View>
      <Button
        class={
          "absolute -top-2 -right-2 w-5 h-5 rounded-full items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 bg-[#7a3028]" +
          feedback
        }
        accessibilityLabel={"新增子节点 · " + n.title}
        onPress={() => m.start("node", undefined, n.id)}
      >
        <BookIcon icon="plus" size={10} color="#ffffff" />
      </Button>
      {sides.map((side) => (
        <View
          class={
            "absolute items-center justify-center " +
            (p.connecting || p.selected
              ? ""
              : "opacity-0 group-hover:opacity-100 focus-within:opacity-100")
          }
          style={{
            left: ports[side].x * scale() - 9,
            top: ports[side].y * scale() - 9,
            width: 18,
            height: 18,
          }}
          dragValue={m.token(n.id, side)}
        >
          <Button
            testID={"storyPort-" + n.id + "-" + side}
            accessibilityLabel={n.title + " · 拖出连线 " + side}
            class={
              "rounded-full w-3 h-3 border-2 border-[#99412b] dark:border-[#e69b79] bg-[#fffdf8] dark:bg-[#312f29] hover:bg-[#ad6046]" +
              feedback
            }
            onPress={p.select}
          />
        </View>
      ))}
    </View>
  );
}

export function StoryGraph(p: Props) {
  const m = p.m,
    v = m.view;
  const showMini = computed<boolean>(
    () => m.size().height > 210 && m.size().width > 250 && v().cards.length > 0,
  );
  const selected = signal<number | undefined>(undefined);
  const menu = signal<Menu | null>(null);
  const drag = signal<Drag | null>(null);
  let pan: (Point & { frame: Frame }) | undefined;
  let grab: (Point & { id: number }) | undefined;
  const clear = () => {
    menu.set(null);
    selected.set(undefined);
    m.notice.set("");
  };
  const target = (point: Point) => nodeAt(v().cards, point, v().scale)?.n.id;
  function connect(to: number) {
    const from = selected();
    clear();
    if (from !== undefined && from !== to) m.link(from, to);
  }
  function choose(n: StoryNode) {
    if (selected() !== undefined) connect(n.id);
    else {
      clear();
      m.start("node", n.id);
    }
  }
  function readDrag(value: unknown, point: Point): Drag | null {
    if (typeof value !== "string") return null;
    const parts = value.split("/");
    const id = Number(parts[3]),
      side = parts[4] as Drag["side"];
    if (
      (side !== "move" && !sides.includes(side)) ||
      value !== m.token(id, side) ||
      !v().positions.has(String(id))
    )
      return null;
    const off = side === "move" && grab?.id === id ? grab : undefined;
    return { id, side, x: point.x + (off?.x ?? 0), y: point.y + (off?.y ?? 0) };
  }
  function drop(value: unknown, point: Point) {
    const d = readDrag(value, point);
    drag.set(null);
    clear();
    if (!d) return;
    if (d.side === "move") {
      m.move(d.id, d);
      return;
    }
    const to = target(d);
    if (to === undefined) menu.set({ x: d.x, y: d.y, from: d.id });
    else if (to !== d.id) m.link(d.id, to);
  }
  function context(point: Point) {
    const edge = v().paths.findLast((edge) =>
      nearCurve(edge.curve, point),
    )?.edge;
    menu.set({ ...point, edge, from: edge ? undefined : selected() });
  }
  const row = (title: string, run: () => void, danger = false) => (
    <Button
      testID={"storyAction-" + title}
      class={"px-3 h-8 justify-center rounded hover:bg-[#99755321]" + feedback}
      onPress={() => {
        clear();
        run();
      }}
    >
      <Text
        class={
          "text-[13px] " + (danger ? "text-[#a63a27] dark:text-[#ffab8f]" : ink)
        }
      >
        {title}
      </Text>
    </Button>
  );
  function showMenu(at: Menu) {
    const { node, from, edge } = at;
    const pos = unproject(v().viewport, at);
    return (
      <View class="absolute inset-0">
        <Button
          class="absolute inset-0"
          onPress={clear}
          accessibilityLabel="关闭画布菜单"
        />
        <View
          class="absolute rounded-lg border border-[#94765244] bg-[#fffdfa] dark:bg-[#373129] shadow-lg p-1"
          style={{
            left: Math.max(2, Math.min(at.x, m.size().width - 148)),
            top: Math.max(
              2,
              Math.min(at.y, m.size().height - (node ? 142 : 48)),
            ),
            width: 144,
          }}
        >
          {node ? (
            <View>
              {row("编辑节点", () => m.start("node", node.id))}
              {row("加分支", () => m.start("node", undefined, node.id))}
              {row("加同级", () => m.start("node", undefined, node.id, "peer"))}
              {row(
                "删除节点",
                () => {
                  m.start("node", node.id);
                  m.remove();
                },
                true,
              )}
            </View>
          ) : edge ? (
            row("删除连线", () => m.cut(edge), true)
          ) : (
            row(from === undefined ? "新建节点" : "新建节点并连线", () =>
              m.start("node", undefined, from, "link", pos),
            )
          )}
        </View>
      </View>
    );
  }
  return (
    <View
      class="flex-1 overflow-hidden rounded-lg border border-[#998e783d] bg-[#f8f6ef] dark:bg-[#23231f]"
      testID="storyViewport"
      onLayout={(e) => {
        const { width, height } = e.bounds.size;
        if (
          width > 0 &&
          height > 0 &&
          (width !== m.size().width || height !== m.size().height)
        )
          m.size.set({ width, height });
      }}
      onPinch={(e) => m.zoom(v().scale * (1 + e.delta), e.position)}
      onWheel={(e) =>
        m.zoom(
          v().scale *
            Math.exp(-e.delta.y * (e.deltaMode === "lines" ? 0.1 : 0.002)),
          e.position,
        )
      }
      onDragOver={(e) => drag.set(readDrag(e.value, e))}
      onDragLeave={() => drag.set(null)}
      onDrop={(e) => drop(e.value, e)}
    >
      <Canvas
        class="absolute inset-0"
        testID="storyMap"
        onContextMenu={(e) => context(e.position)}
        onTouchStart={(e) => {
          pan = { x: e.pageX, y: e.pageY, frame: v().viewport };
        }}
        onTouchMove={(e) => {
          if (!pan) return;
          const f = pan.frame,
            dx = e.pageX - pan.x,
            dy = e.pageY - pan.y;
          if (Math.hypot(dx, dy) < 3) return;
          m.camera.set({
            scale: f.scale,
            x: f.x - dx / f.scale,
            y: f.y - dy / f.scale,
          });
        }}
        onTouchEnd={(e) => {
          if (pan && Math.hypot(e.pageX - pan.x, e.pageY - pan.y) < 3) {
            const point = { x: e.locationX, y: e.locationY };
            if (
              selected() !== undefined ||
              v().paths.some((edge) => nearCurve(edge.curve, point))
            )
              context(point);
            else clear();
          }
          pan = undefined;
        }}
        onTouchCancel={() => {
          pan = undefined;
        }}
        draw={(cx, size) => {
          const { scale, paths, positions } = v();
          cx.fillStyle = dark() ? "#b8a17f56" : "#97816042";
          for (let x = 9; x < size.width; x += 18)
            for (let y = 9; y < size.height; y += 18)
              cx.fillRect(x, y, 1.6, 1.6);
          for (const { edge, curve } of paths) {
            const { a, b, u, v: end } = curve;
            cx.strokeStyle =
              edge.relationType === "conflict"
                ? "#ba4935"
                : dark()
                  ? "#c48d7b"
                  : "#986354";
            cx.lineWidth = 2;
            cx.setLineDash(edge.relationType === "link" ? [6, 5] : []);
            cx.beginPath();
            cx.moveTo(a.x, a.y);
            cx.bezierCurveTo(u.x, u.y, end.x, end.y, b.x, b.y);
            cx.stroke();
            const angle = Math.atan2(b.y - end.y, b.x - end.x);
            cx.setLineDash([]);
            cx.beginPath();
            for (const dir of [-0.52, 0.52]) {
              cx.moveTo(b.x, b.y);
              cx.lineTo(
                b.x - 8 * Math.cos(angle + dir),
                b.y - 8 * Math.sin(angle + dir),
              );
            }
            cx.stroke();
          }
          const d = drag();
          if (!d) return;
          cx.strokeStyle = accent();
          cx.lineWidth = 2;
          cx.setLineDash([6, 5]);
          if (d.side === "move")
            cx.strokeRect(
              d.x - 90 * scale,
              d.y - 65 * scale,
              180 * scale,
              130 * scale,
            );
          else {
            const src = positions.get(String(d.id));
            if (!src) return;
            const start = portAt(src, d.side, scale);
            cx.beginPath();
            cx.moveTo(start.x, start.y);
            cx.lineTo(d.x, d.y);
            cx.stroke();
          }
        }}
      />
      {v().paths.map(({ a, b, curve, edge }) => {
        const open = () => menu.set({ ...curve.mid, edge });
        const size = Math.min(
          80,
          Math.max(
            18,
            Math.hypot(curve.a.x - curve.b.x, curve.a.y - curve.b.y) - 6,
          ),
        );
        return (
          <Button
            class={
              "absolute rounded-full items-center justify-center hover:bg-[#a5694320]" +
              feedback
            }
            style={{
              left: curve.mid.x - size / 2,
              top: curve.mid.y - 11,
              width: size,
              height: 22,
            }}
            testID={
              "storyEdge-" + a.n.id + "-" + b.n.id + "-" + edge.relationType
            }
            accessibilityLabel={"连线 · " + a.n.title + " → " + b.n.title}
            onPress={open}
            onContextMenu={open}
          >
            {edge.description ||
            !["link", "branch", "peer"].includes(
              edge.relationType ?? "link",
            ) ? (
              <Text class="rounded-full px-1 bg-[#fffdf8] text-[#824936] dark:bg-[#393731] dark:text-[#f2c8b5] text-[11px] line-clamp-1">
                {edge.description || label(nodeRelations, edge.relationType)}
              </Text>
            ) : null}
          </Button>
        );
      })}
      {v().cards.map((c) => (
        <NodeCard
          m={m}
          n={c.n}
          point={c}
          grab={(offset) => {
            grab = { id: c.n.id, ...offset };
          }}
          selected={selected() === c.n.id}
          highlighted={
            !!drag() && drag()?.side !== "move" && target(drag()!) === c.n.id
          }
          connecting={
            selected() !== undefined || (!!drag() && drag()?.side !== "move")
          }
          menu={(point) => menu.set({ ...point, node: c.n })}
          choose={() => choose(c.n)}
          select={() => {
            if (selected() !== undefined) connect(c.n.id);
            else {
              selected.set(c.n.id);
              m.notice.set("点选另一节点连接，或点空白处新建");
            }
          }}
        />
      ))}
      {showMini() ? <MiniMap m={m} /> : null}
      {menu() ? showMenu(menu()!) : null}
    </View>
  );
}
