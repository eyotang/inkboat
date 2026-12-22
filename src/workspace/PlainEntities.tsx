import { Canvas, Text, View, cleanup, computed, effect, signal } from "nsh";
import type { ApplicationState } from "../state/application";
import {
  entityLines,
  entityHits,
  type EntityHit,
} from "../core/plainEntityLayout";

type Point = { x: number; y: number };
export function plainEntities(
  app: ApplicationState,
  top: () => number,
  inset: () => number,
  viewport: () => number,
) {
  const { desk, entities: m } = app,
    prefs = desk.prefs,
    scroll = app.paper.scrollY;
  let hits: EntityHit[] = [];
  function move(e: { position: Point; pagePosition: Point }) {
    const { x, y } = e.position;
    if (
      app.closing.composing() ||
      app.navigation.section() ||
      app.palette.visible() ||
      app.find.pending() ||
      app.wordLibrary.visible()
    )
      return m.hide();
    const h = hits.find(
      (r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom,
    );
    if (!h) return m.leave();
    const dx = e.pagePosition.x - x,
      dy = e.pagePosition.y - y;
    m.show(h.group, {
      left: h.left + dx,
      right: h.right + dx,
      top: h.top + dy,
      bottom: h.bottom + dy,
    });
  }
  function Marks() {
    const body = computed(() => app.session.c().body);
    const spans = computed(() =>
      app.closing.composing() ? [] : m.index().scan(body()),
    );
    const left = () => (body().includes("\n") ? 0 : inset());
    const lines = signal<ReturnType<typeof entityLines>>([]);
    effect(() => {
      scroll();
      spans();
      lines();
      m.hide();
      if (!spans().length) hits = [];
    });
    cleanup(() => {
      hits = [];
      m.hide();
    });
    return (
      <View
        class="absolute inset-0"
        accessible={false}
        style={{ pointerEvents: "none" }}
      >
        {spans().length ? (
          <View class="absolute inset-0" style={{ pointerEvents: "none" }}>
            <Text
              allowFontScaling={false}
              accessible={false}
              class="absolute right-0"
              onTextLayout={(e) => lines.set(entityLines(body(), e.lines))}
              style={{
                pointerEvents: "none",
                left: left(),
                top: top(),
                color: "#00000000",
                fontFamily: app.fonts.family() || undefined,
                fontSize: prefs().fontSize,
                textAlign: prefs().alignMode,
                fontWeight: prefs().fontBold ? 700 : 400,
                letterSpacing: prefs().fontSize * 0.05,
                lineHeight: desk.lineHeight(),
              }}
            >
              {body()}
            </Text>
            <Canvas
              testID="plainEntities"
              class="absolute left-0 right-0"
              style={{
                pointerEvents: "none",
                top: scroll(),
                height: viewport(),
              }}
              draw={(cx, { height }) => {
                const list = spans(),
                  size = prefs().fontSize,
                  offset = top() - scroll();
                cx.font =
                  (prefs().fontBold ? "bold " : "") +
                  size +
                  "px " +
                  (app.fonts.family() || "sans-serif");
                hits = entityHits(
                  lines(),
                  list,
                  { size, offset, height, left: left() },
                  (glyph) => cx.measureText(glyph).width,
                );
                for (const hit of hits) {
                  const role = hit.group.cards[0].kind === "角色";
                  const y = hit.top + 1 + offset,
                    width = hit.right - hit.left;
                  cx.fillStyle = role ? "#d9770629" : "#14b8a624";
                  cx.fillRect(hit.left, y, width, size + 3);
                  cx.fillStyle = role ? "#d97706" : "#14b8a6";
                  cx.fillRect(hit.left, y + size + 2, width, 1);
                }
              }}
            />
          </View>
        ) : null}
      </View>
    );
  }
  return { Marks, move, leave: m.leave };
}
