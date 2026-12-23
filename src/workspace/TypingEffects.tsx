// Native-canvas interpretation of the reference implementation 2.1.3 useTypingFeedback.ts
// and Writing/index.scss. The input owns the caret, never the animation.
import {
  Canvas,
  View,
  cleanup,
  computed,
  createAnimatedValue,
  effect,
  untracked,
  reduceMotion,
  signal,
} from "nsh";
import type { ApplicationState } from "../state/application";
import { typingBurst, type TypingBurst } from "../core/typingBurst";
import { burstStyle, paintBurst, anchorX, anchorY } from "./TypingPaint";
import { colors } from "./Skin";

type Mark = { burst: TypingBurst; x: number; y: number };

export function createTypingFeedback(app: ApplicationState) {
  const marks = signal<Mark[]>([]);
  const chapter = computed(app.session.c);
  const mode = computed(() =>
    reduceMotion() ? "none" : app.desk.prefs().typingEffect,
  );
  let point:
    | { owner: ReturnType<typeof chapter>; x: number; y: number; stamp: number }
    | undefined;
  let queued: number | undefined;
  function reset() {
    point = undefined;
    cancelAnimationFrame(queued);
    queued = undefined;
    marks.update((items) => (items.length ? [] : items));
  }
  effect(() => {
    chapter();
    mode();
    untracked(reset);
  });
  cleanup(() => cancelAnimationFrame(queued));
  function caret(x: number, y: number, height: number) {
    if (mode() === "none" || height <= 0) return;
    point = { owner: chapter(), x, y: y + height - 5, stamp: Date.now() };
  }
  // Depending on the host, onCaretMove can arrive just before or after
  // onChange. Join the pair once on the next frame, without polling.
  function input(value: string, source?: "key" | "paste", limit?: number) {
    if (queued !== undefined) {
      cancelAnimationFrame(queued);
      queued = undefined;
    }
    const kind = mode();
    if (
      kind === "none" ||
      source !== "key" ||
      app.closing.composing() ||
      value.length <= chapter().body.length
    )
      return;
    const owner = chapter();
    queued = requestAnimationFrame(() => {
      queued = undefined;
      const caret = point;
      point = undefined;
      if (
        !caret ||
        caret.owner !== owner ||
        owner !== chapter() ||
        owner.body !== value ||
        mode() !== kind ||
        Date.now() - caret.stamp > 120 ||
        app.closing.composing()
      )
        return;
      const burst = typingBurst(kind, colors(app));
      // The typewriter scroll is applied in the same frame. Its target
      // baseline caps the pre-scroll caret when text was appended.
      const y = limit && limit > 0 ? Math.min(caret.y, limit - 5) : caret.y;
      marks.update((active) => [...active.slice(-7), { x: caret.x, y, burst }]);
    });
  }
  const finish = (done: Mark) =>
    marks.update((active) => active.filter((mark) => mark !== done));
  return { marks, reset, input, caret, finish };
}

function Burst(p: { item: Mark; finish: (m: Mark) => void }) {
  const mark = p.item;
  const elapsed = createAnimatedValue(0);
  let running = true;
  void elapsed
    .timing(mark.burst.duration, {
      duration: mark.burst.duration,
      frameRate: 60,
      easing: "linear",
    })
    .then(() => {
      if (!running) return;
      running = false;
      p.finish(mark);
    });
  cleanup(() => {
    if (!running) return;
    running = false;
    void elapsed.stop();
  });
  return (
    <Canvas
      testID={"typing-" + mark.burst.kind}
      class="absolute"
      style={{
        pointerEvents: "none",
        ...burstStyle(mark.burst.kind, elapsed),
        left: mark.x - anchorX,
        top: mark.y - anchorY,
        width: 160,
        height: 176,
      }}
      draw={(cx) => paintBurst(cx, elapsed, mark.burst)}
    />
  );
}
export function TypingEffects(p: {
  feedback: ReturnType<typeof createTypingFeedback>;
}) {
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "none" }}>
      <Each of={p.feedback.marks()}>
        {(item) => <Burst item={item()} finish={p.feedback.finish} />}
      </Each>
    </View>
  );
}
