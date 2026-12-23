import { interfaceFont } from "../ui/typography";
import { Canvas, Text, View } from "nsh";
import { Button } from "nsh/base";
import {
  actorSides,
  actorPorts,
  actorPort,
  actorWidth,
  actorHeight,
  relationLabels,
  type RelationType,
} from "../core/characterCanvas";
import { roles } from "../core/character";
import { nearCurve, type Point, type Frame } from "../core/storyCanvas";
import { themes } from "../core/skin";
import type { CharacterCanvasState } from "../state/characterCanvas";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { LoreProps } from "./WritingLoreForm";

export type CanvasProps = LoreProps & { g: CharacterCanvasState };
export const palette = (p: CanvasProps) =>
  themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
export const accent = (p: CanvasProps) =>
  dark() ? "#e39b80" : palette(p).accent;
// The upstream chart colors and glass surfaces vary with the writing paper.
const tones = {
  new: {
    family: "#a66a2e",
    friend: "#4c6a52",
    enemy: "#a63f32",
    border: "#ddd9d1",
    button: "#b8b1a7",
    card: "#f3f1ec",
  },
  yellow: {
    family: "#5b6d4d",
    friend: "#526b4c",
    enemy: "#9e3f2f",
    border: "#d8c9b3",
    button: "#b9a68c",
    card: "#ebe1ce",
  },
  green: {
    family: "#a66a2c",
    friend: "#4c684b",
    enemy: "#a04435",
    border: "#d0d4c9",
    button: "#aeb4a6",
    card: "#e7e7dd",
  },
  dark: {
    family: "#d09a52",
    friend: "#788a6a",
    enemy: "#c35a47",
    border: "#38352f",
    button: "#575249",
    card: "#181815",
  },
};
export const tone = (p: CanvasProps) =>
  tones[dark() ? "dark" : p.app.desk.prefs().paperTone];
export const lineColor = (p: CanvasProps, name: string) =>
  name === "family" || name === "friend" || name === "enemy"
    ? tone(p)[name]
    : name === "love"
      ? palette(p).accent
      : palette(p).secondary;
type Node = ReturnType<CharacterCanvasState["positions"]>[number];
function Actor(p: CanvasProps & { node: Node }) {
  const { g, node } = p,
    { index, card } = node;
  const role = card.character?.role ?? 0;
  const z = () => g.frame().scale,
    w = () => actorWidth * z(),
    h = () => actorHeight * z();
  const selected = () => g.picked() === card || g.hoverTarget() === card;
  const point = () => (g.moving()?.index === index ? g.moving()! : node);
  const connecting = () =>
    g.source() !== null || (!!g.drag() && g.drag()!.side !== "move");
  return (
    <View
      class="absolute group"
      style={{ top: point().y, left: point().x, width: w(), height: h() }}
    >
      <View
        class="flex-1"
        dragValue={g.token(index)}
        onTouchStart={(e) => g.grabAt(index, e.locationX, e.locationY)}
        onContextMenu={(e) =>
          g.context({
            node: card,
            x: node.x + e.position.x,
            y: node.y + e.position.y,
          })
        }
      >
        <Button
          testID={"actor-" + index}
          accessibilityLabel={card.title || "未命名"}
          selected={selected()}
          class={
            "flex-1 border justify-center overflow-hidden hover:opacity-90" +
            feedback
          }
          style={{
            cursor: "grab",
            borderRadius: 8 * z(),
            borderColor: selected() ? accent(p) : tone(p).border,
            borderWidth: selected() ? 1.6 : 1,
            backgroundColor: tone(p).card,
            boxShadow: selected()
              ? [
                  {
                    x: 0,
                    y: 0,
                    blur: 0,
                    spread: 2 * z(),
                    color: accent(p) + "38",
                  },
                ]
              : [{ x: 0, y: 8 * z(), blur: 20 * z(), color: "#241f1b1a" }],
            paddingHorizontal: 12 * z(),
            gap: Math.max(1, 8 * z()),
            paddingBottom: 2 * z(),
          }}
          onPress={() => g.choose(card)}
        >
          <Text
            class="line-clamp-1 font-bold"
            style={{
              fontFamily: interfaceFont,
              fontSize: Math.max(8, 14 * z()),
              color: palette(p).ink,
            }}
          >
            {card.title || "未命名"}
          </Text>
          <Text
            class="line-clamp-1"
            style={{
              fontFamily: interfaceFont,
              fontSize: Math.max(7, 11 * z()),
              color:
                role === 0
                  ? accent(p)
                  : role === 2
                    ? lineColor(p, "enemy")
                    : palette(p).secondary,
            }}
          >
            {roles[role] || "角色"}
          </Text>
        </Button>
      </View>
      {actorSides.map((side) => (
        <View
          class={
            "absolute items-center justify-center " +
            (connecting() || selected()
              ? ""
              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")
          }
          style={{
            left: actorPorts[side].x * z() - 9,
            top: actorPorts[side].y * z() - 9,
            width: 18,
            height: 18,
          }}
          dragValue={g.token(index, side)}
        >
          <Button
            testID={"actor-port-" + index + "-" + side}
            accessibilityLabel={card.title + " · 连线 " + side}
            class={"rounded-full border-2 hover:opacity-75" + feedback}
            style={{
              cursor: "crosshair",
              width: Math.max(10, 12 * z()),
              height: Math.max(10, 12 * z()),
              borderColor: accent(p),
              backgroundColor:
                g.source() === card ? accent(p) : palette(p).surface,
            }}
            onPress={() => g.begin(card)}
          />
        </View>
      ))}
    </View>
  );
}

export function WritingLoreMap(p: CanvasProps) {
  const { g } = p;
  const edgeAt = (point: Point) =>
    g.paths().findLast((v) => nearCurve(v.curve, point))?.edge;
  let pan: (Point & { frame: Frame }) | undefined;
  function click(point: Point) {
    const edge = edgeAt(point);
    if (edge) g.open(edge);
    else if (g.source()) g.context({ ...point, from: g.source()! });
    else g.dismiss();
  }
  return (
    <View
      class="flex-1 overflow-hidden"
      testID="characterCanvas"
      onLayout={(e) => g.setSize(e.bounds.size.width, e.bounds.size.height)}
      onPinch={(e) => g.zoom(g.frame().scale * (1 + e.delta), e.position)}
      onWheel={(e) =>
        g.zoom(
          g.frame().scale *
            Math.exp(-e.delta.y * (e.deltaMode === "lines" ? 0.1 : 0.002)),
          e.position,
        )
      }
      onDragOver={(e) => g.dragging(e.value, e)}
      onDragLeave={() => g.drag.set(null)}
      onDrop={(e) => g.drop(e.value, e)}
    >
      <Canvas
        class="absolute inset-0"
        testID="actor-map"
        onContextMenu={(e) =>
          g.context({ ...e.position, edge: edgeAt(e.position) })
        }
        onTouchStart={(e) => {
          pan = { x: e.pageX, y: e.pageY, frame: g.frame() };
        }}
        onTouchMove={(e) => {
          if (!pan) return;
          const dx = e.pageX - pan.x,
            dy = e.pageY - pan.y;
          if (Math.hypot(dx, dy) >= 3) g.pan(pan.frame, dx, dy);
        }}
        onTouchEnd={(e) => {
          if (pan && Math.hypot(e.pageX - pan.x, e.pageY - pan.y) < 3)
            click({ x: e.locationX, y: e.locationY });
          pan = undefined;
        }}
        onTouchCancel={() => {
          pan = undefined;
        }}
        draw={(ctx, size) => {
          const scale = g.frame().scale;
          ctx.fillStyle = palette(p).secondary + "29";
          for (let x = 9; x < size.width; x += 18)
            for (let y = 9; y < size.height; y += 18)
              ctx.fillRect(x - 1, y - 1, 2, 2);
          for (const { curve, edge } of g.paths()) {
            const { a, b, u, v } = curve;
            ctx.lineWidth =
              (g.editing()?.edge.link === edge.link ? 3.5 : 2) * scale;
            ctx.strokeStyle = lineColor(p, edge.type);
            ctx.setLineDash(
              edge.type === "enemy" ? [7 * scale, 5 * scale] : [],
            );
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.bezierCurveTo(u.x, u.y, v.x, v.y, b.x, b.y);
            ctx.stroke();
          }
          const d = g.drag();
          if (!d || d.side === "move") return;
          ctx.lineWidth = 2;
          ctx.strokeStyle = accent(p);
          ctx.setLineDash([6, 5]);
          const node = g.positions()[d.index];
          if (!node) return;
          const start = actorPort(node, d.side, scale);
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(d.x, d.y);
          ctx.stroke();
        }}
      />
      {g.paths().map(({ edge, curve }, index) => {
        const { mid } = curve;
        const label =
          edge.link.label ||
          (Object.hasOwn(relationLabels, edge.type)
            ? relationLabels[edge.type as RelationType]
            : "关系");
        const z = Math.max(0.66, g.frame().scale),
          width =
            Math.min(184, Math.max(28, Array.from(label).length * 12 + 12)) * z;
        return (
          <Button
            testID={"actor-edge-" + index}
            class={
              "absolute rounded-md items-center justify-center hover:opacity-75" +
              feedback
            }
            accessibilityLabel={
              edge.from.title + " · " + label + " · " + edge.to.title
            }
            style={{
              left: mid.x - width / 2,
              top: mid.y - 10 * z,
              width,
              height: 20 * z,
              backgroundColor: palette(p).paper + "fb",
            }}
            onPress={() => g.open(edge)}
            onContextMenu={() => g.context({ ...mid, edge })}
          >
            <Text
              class="line-clamp-1"
              style={{
                fontFamily: interfaceFont,
                fontSize: 12 * z,
                color: palette(p).ink,
              }}
            >
              {label}
            </Text>
          </Button>
        );
      })}
      {g.visible().map((node) => (
        <Actor {...p} node={node} />
      ))}
      {!g.positions().length ? (
        <View
          class="absolute inset-0 items-center justify-center gap-2"
          style={{ pointerEvents: "none" }}
        >
          <Glyph name="user" size={28} color={palette(p).secondary + "b3"} />
          <Text
            style={{
              fontFamily: interfaceFont,
              fontSize: 14,
              color: palette(p).secondary,
            }}
          >
            还没有角色
          </Text>
          <Text
            style={{
              fontFamily: interfaceFont,
              fontSize: 12,
              color: palette(p).secondary,
            }}
          >
            右键画布任意位置新建角色
          </Text>
        </View>
      ) : null}
    </View>
  );
}
