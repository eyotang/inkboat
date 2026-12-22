import {
  View,
  cleanup,
  computed,
  effect,
  reduceMotion,
  signal,
  type WheelEvent,
} from "nsh";
import { chapterScroll } from "../core/chapterScroll";
import type { ApplicationState } from "../state/application";
import { Glyph } from "../ui/Glyph";
import { colors } from "./Skin";

// Input and RichEditor own different native scroll views. Keep one thumb,
// one set of margins and one interruptible return-to-top action for both.
export function createChapterNavigation(
  app: ApplicationState,
  go: (y: number) => void,
  viewport: () => number,
) {
  const content = signal(0),
    margin = signal(0);
  const y = app.paper.scrollY;
  const state = computed(() => chapterScroll(y(), content(), viewport()));
  const chapter = computed(app.session.c);
  const moving = signal(false),
    hovered = signal(false),
    focused = signal(false);
  const visible = computed(
    () =>
      !app.wordLibrary.visible() &&
      (state().bottom ||
        (state().away && (moving() || hovered() || focused()))),
  );
  let idle: number | undefined;
  let animation: number | undefined, lastFrame: number | undefined;
  // NSH blurs the input just before press-down. Restore only that field
  // within this frame, never a stale draft when another control had focus.
  let previous: { focus(): void } | undefined, clear: number | undefined;
  function lostFocus(field: { focus(): void }) {
    cancelAnimationFrame(clear);
    previous = field;
    clear = requestAnimationFrame(() => {
      previous = undefined;
    });
  }
  function restore() {
    previous?.focus();
    previous = undefined;
  }
  function stop() {
    cancelAnimationFrame(animation);
    animation = undefined;
    lastFrame = undefined;
  }
  function reset() {
    stop();
    previous = undefined;
    clearTimeout(idle);
    moving.set(false);
    hovered.set(false);
    focused.set(false);
  }
  effect(() => {
    chapter();
    app.wordLibrary.visible();
    reset();
  });
  effect(() => {
    if (!visible()) {
      hovered.set(false);
      focused.set(false);
    }
  });
  cleanup(() => {
    stop();
    cancelAnimationFrame(clear);
    clearTimeout(idle);
  });
  function changed(top: number, height: number) {
    content.set(height);
    if (top === y() || app.wordLibrary.visible()) return;
    // An intervening wheel gesture, caret movement or find jump wins over
    // the animation. The host may deliver more than one offset per frame.
    if (
      animation !== undefined &&
      lastFrame !== undefined &&
      (top > y() + 1 || top < lastFrame - 1)
    )
      stop();
    moving.set(true);
    clearTimeout(idle);
    idle = setTimeout(() => moving.set(false), 1600);
  }
  function move(top: number) {
    stop();
    go(Math.max(0, Math.min(state().limit, top)));
  }
  function wheel(e: WheelEvent) {
    if (e.delta.y)
      move(
        state().position +
          e.delta.y *
            (e.deltaMode === "lines" ? app.desk.lineHeight() : 1),
      );
  }
  function back() {
    stop();
    const from = state().position,
      start = Date.now();
    if (!from || reduceMotion()) return go(0);
    const target = chapter();
    function tick() {
      animation = undefined;
      if (chapter() !== target) return;
      const t = Math.min(1, Math.max(0, (Date.now() - start) / 300));
      lastFrame = Math.round(from * (1 - t) ** 3);
      go(lastFrame);
      if (t < 1) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  }
  return {
    lostFocus,
    restore,
    state,
    content,
    viewport,
    margin,
    visible,
    hovered,
    focused,
    changed,
    move,
    wheel,
    stop,
    back,
  };
}

export function ChapterNavigation(p: {
  app: ApplicationState;
  navigation: ReturnType<typeof createChapterNavigation>;
}) {
  const n = p.navigation,
    theme = () => colors(p.app);
  const hot = signal(false);
  let grab: { y: number; start: number; ratio: number } | undefined;
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "box-none" }}>
      <View
        testID="sheetLeft"
        class="absolute top-0 bottom-0 left-0"
        style={{ width: n.margin() }}
        onWheel={n.wheel}
      />
      <View
        testID="sheetRight"
        class="absolute top-0 bottom-0 right-0"
        style={{ width: n.margin() + 12 }}
        onWheel={n.wheel}
      />
      {n.state().limit > 0 ? (
        <View
          class="absolute top-0 bottom-0 right-0 w-3"
          testID="chapterTrack"
          role="scrollbar"
          accessibilityLabel="正文滚动条"
          focusable={false}
          style={{
            backgroundColor: hot() ? theme().ink + "1f" : "transparent",
          }}
          onMouseEnter={() => hot.set(true)}
          onMouseLeave={() => hot.set(false)}
          onWheel={n.wheel}
          onPressDown={n.restore}
          onPress={(e) => {
            const { start, thumb, position } = n.state();
            if (e.position.y < start) n.move(position - n.viewport());
            else if (e.position.y > start + thumb)
              n.move(position + n.viewport());
          }}
          onPanStart={(e) => {
            const { position, travel, limit } = n.state();
            if (travel > 0)
              grab = { y: e.origin.y, start: position, ratio: limit / travel };
          }}
          onMouseMove={(e) => {
            if (grab && e.pressedButton === "left")
              n.move(grab.start + (e.pagePosition.y - grab.y) * grab.ratio);
          }}
          onPanEnd={(e) => {
            if (grab)
              n.move(
                grab.start + (e.cancelled ? 0 : e.translation.y * grab.ratio),
              );
            grab = undefined;
          }}
        >
          <View
            testID="chapterThumb"
            class="absolute rounded-full"
            style={{
              pointerEvents: "none",
              top: n.state().start + 4,
              left: 4,
              height: Math.max(0, n.state().thumb - 8),
              width: 4,
              backgroundColor: theme().secondary + (hot() ? "d9" : "99"),
            }}
          />
        </View>
      ) : null}
      {n.visible() ? (
        <View
          testID="chapterTop"
          role="button"
          accessibilityLabel="返回顶部"
          class="absolute items-center justify-center shadow-md border"
          style={{
            right: 26,
            bottom: 20,
            width: 38,
            height: 38,
            borderRadius: 10,
            borderColor: theme().divider,
            backgroundColor: theme().surface,
            cursor: "pointer",
          }}
          hoverStyle={{
            borderColor: theme().secondary + "80",
            backgroundColor: theme().bar,
          }}
          focusVisibleStyle={{ borderColor: theme().ink }}
          onMouseEnter={() => n.hovered.set(true)}
          onMouseLeave={() => n.hovered.set(false)}
          onFocusIn={() => n.focused.set(true)}
          onFocusOut={() => n.focused.set(false)}
          onPressDown={n.restore}
          onPress={n.back}
          onWheel={n.wheel}
        >
          <Glyph
            name="arrowUp"
            size={14}
            color={n.hovered() || n.focused() ? theme().ink : theme().secondary}
          />
        </View>
      ) : null}
    </View>
  );
}
