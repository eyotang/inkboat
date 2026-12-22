import { signal } from "nsh";
import type { ApplicationState } from "../state/application";

type Chapter = ReturnType<ApplicationState["session"]["c"]>;
type TextVersion = Pick<Chapter, "body" | "rich" | "formatted">;
type Direction = "undo" | "redo";
type Stack = {
  current: TextVersion;
  undo: TextVersion[];
  redo: TextVersion[];
  time: number;
  direction: number;
};
const version = ({ body, rich, formatted }: Chapter): TextVersion => ({
  body,
  rich,
  formatted,
});
const matches = (c: Chapter, v: TextVersion) =>
  c.body === v.body && c.rich === v.rich && c.formatted === v.formatted;
function push(list: TextVersion[], v: TextVersion) {
  list.push(v);
  let total = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    total += list[i].body.length;
    if (i < list.length - 1 && (total > 2_000_000 || list.length - i > 64)) {
      list.splice(0, i + 1);
      break;
    }
  }
}

// InputRef has no undo command. Keep transient plain-editor steps separate
// from the persistent chapter history and the rich editor's own transactions.
// The formatter creates fresh nodes, so the old format references stay intact.
function createHistory(app: ApplicationState) {
  const stacks = new WeakMap<Chapter, Stack>();
  const revision = signal(0);
  const { session } = app;
  type NativeHistory = {
    current: () => boolean;
    available: (direction: Direction) => boolean;
    move: (direction: Direction) => void;
  };
  const native = signal<NativeHistory | null>(null);
  function attach(history: NativeHistory) {
    native.set(history);
    return () => native.update((value) => (value === history ? null : value));
  }
  function stack(target: Chapter) {
    let state = stacks.get(target);
    if (!state || !matches(target, state.current)) {
      state = {
        current: version(target),
        undo: [],
        redo: [],
        time: -Infinity,
        direction: 0,
      };
      stacks.set(target, state);
    }
    return state;
  }
  // The dedicated formatting panel is one operation in the draft history.
  // In the draft itself mirror native groups, so closing the native editor
  // (switch chapter, return to plain text) doesn't discard undo or redo.
  const accounting = new WeakMap<TextVersion, (undo: boolean) => void>();
  const selections = new WeakMap<TextVersion, { start: number; end: number }>();
  const insertedCarets = new WeakMap<TextVersion, number>();
  const replacementRanges = new WeakMap<
    TextVersion,
    { start: number; end: number }
  >();
  function replace(change: () => void, after?: { start: number; end: number }) {
    const range = app.assistant.selection.caret();
    const batch = beginFormatting();
    if (
      !batch.save(() => {
        change();
        if (after) app.assistant.selection.mark(after, true);
      })
    )
      return false;
    if (range) {
      selections.set(stack(session.c()).current, {
        start: range.start,
        end: range.end,
      });
      if (after) replacementRanges.set(stack(session.c()).current, after);
    }
    return true;
  }
  function beginFormatting(replay?: (undo: boolean) => void) {
    const target = session.c(),
      state = stack(target),
      original = state.current,
      redo = state.redo;
    let recorded = false,
      expected = original,
      depth = 0;
    const current = () =>
      session.ready() &&
      target === session.c() &&
      state === stacks.get(target) &&
      expected === state.current &&
      matches(target, state.current);
    function save(
      change: () => void,
      inline?: { depth: number; history: boolean },
    ) {
      if (!current() || app.workflow.contentLocked(target)) return false;
      session.edit(() => {
        change();
        let restored: TextVersion | undefined;
        if (inline) {
          if (inline.history && inline.depth < depth) {
            restored = state.undo.pop();
            push(state.redo, state.current);
          } else {
            if (inline.history) restored = state.redo.pop();
            else state.redo.length = 0;
            if (depth !== inline.depth) push(state.undo, state.current);
          }
          depth = inline.depth;
        } else if (!recorded) {
          push(state.undo, original);
          state.redo = [];
          recorded = true;
        }
        state.direction = 0;
        expected = state.current = version(target);
        if (restored && accounting.has(restored))
          accounting.set(expected, accounting.get(restored)!);
        if (replay) accounting.set(expected, replay);
        if (!inline && matches(target, original)) {
          expected = state.current = original;
          state.undo.pop();
          state.redo = redo;
          recorded = false;
        }
      });
      revision.update((n) => n + 1);
      return true;
    }
    return { current, original, save };
  }
  function input(
    value: string,
    source?: "key" | "paste" | "ai",
    replaced?: { start: number; end: number },
  ) {
    const target = session.c();
    if (value === target.body || app.workflow.contentLocked(target)) return;
    const state = stack(target);
    const now = Date.now(),
      direction = Math.sign(value.length - target.body.length);
    const group =
      source !== "paste" &&
      source !== "ai" &&
      !!direction &&
      direction === state.direction &&
      now >= state.time &&
      now - state.time < 650;
    const before = state.current;
    app.manuscript.input(value, source);
    if (target.body !== value) return;
    if (!group) push(state.undo, before);
    state.redo.length = 0;
    state.direction = source === "paste" || source === "ai" ? 0 : direction;
    state.time = now;
    state.current = version(target);
    if (replaced && replaced.start < replaced.end)
      selections.set(state.current, {
        start: replaced.start,
        end: replaced.end,
      });
    if (replaced)
      insertedCarets.set(
        state.current,
        replaced.end + value.length - before.body.length,
      );
    revision.update((n) => n + 1);
  }
  function available(direction: Direction) {
    revision();
    const target = session.c(),
      state = stacks.get(target);
    return (
      ((native()?.current() && native()?.available(direction)) ||
        (!!state?.[direction].length && matches(target, state.current))) &&
      session.ready() &&
      !app.workflow.contentLocked(target) &&
      !app.closing.composing() &&
      !app.closing.warning() &&
      !app.remote.pending() &&
      !app.navigation.richVisible()
    );
  }
  function move(direction: Direction) {
    if (!available(direction)) return;
    const active = native();
    if (active?.current() && active.available(direction)) {
      active.move(direction);
      return;
    }
    const target = session.c(),
      state = stacks.get(target)!;
    const next = state[direction].at(-1)!;
    app.copilot.cancel();
    session.edit(() => {
      const replay = accounting.get(
        direction === "undo" ? state.current : next,
      );
      if (replay) {
        replay(direction === "undo");
        target.body = next.body;
        target.listen = 0;
        target.edited = Date.now();
      } else app.manuscript.writeManual(target, next.body);
      target.formatted = next.formatted;
      target.rich = next.rich;
      const range =
        direction === "undo"
          ? selections.get(state.current)
          : replacementRanges.get(next);
      if (range) app.assistant.selection.mark(range, true);
      const cursor =
        direction === "redo" ? insertedCarets.get(next) : undefined;
      if (cursor !== undefined)
        app.assistant.selection.mark({ start: cursor, end: cursor });
      state[direction].pop();
      push(state[direction === "undo" ? "redo" : "undo"], state.current);
      state.current = next;
      state.direction = 0;
    });
    revision.update((n) => n + 1);
  }
  return { input, available, move, beginFormatting, attach, replace };
}
const histories = new WeakMap<
  ApplicationState,
  ReturnType<typeof createHistory>
>();
export function draftHistory(app: ApplicationState) {
  let history = histories.get(app);
  if (!history) {
    history = createHistory(app);
    histories.set(app, history);
  }
  return history;
}
