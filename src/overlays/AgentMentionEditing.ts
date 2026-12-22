import { effect, keymap, signal, type InputRef } from "nsh";
import type { ApplicationState } from "../state/application";

export function mentionEditing(m: ApplicationState["studio"]) {
  let input: InputRef | undefined;
  const focused = signal(false),
    composing = signal(false);
  const cursor = signal<{ start: number; end: number }>();
  const armed = signal<number>();
  const mentions = m.context.mentions;
  const tokens = () => mentions.tokens(m.question());
  function move(at: number) {
    armed.set(undefined);
    cursor.set({ start: at, end: at });
    input?.setSelection(at);
  }
  function select(start: number, end: number) {
    const last = cursor();
    if (start === last?.start && end === last.end) return;
    armed.set(undefined);
    if (start === end && !composing()) {
      const hit = tokens().find((t) => t.start < start && start < t.end);
      if (hit) {
        // A horizontal step crosses the entire title. A click snaps to the nearest edge.
        const left =
          last?.end === hit.end ||
          (last?.end !== hit.start && start - hit.start < hit.end - start);
        return move(left ? hit.start : hit.end);
      }
    }
    cursor.set({ start, end });
  }
  effect(() => {
    const range = cursor();
    const text = m.question();
    if (!focused() || composing() || !range || range.start !== range.end)
      return;
    const pos = range.end;
    const rows = tokens();
    const before = rows.find(
      (t) => t.end === pos || (t.end + 1 === pos && text[t.end] === " "),
    );
    const after = rows.find((t) => t.start === pos);
    function erase(hit: typeof before) {
      if (!hit || m.question() !== text || composing() || !focused()) return;
      if (armed() !== hit.start) {
        armed.set(hit.start);
        return;
      }
      m.question.set(mentions.remove(text, hit.reference));
      move(hit.start);
    }
    if (!before && !after) return;
    return keymap.bind(
      {
        ...(before
          ? {
              backspace: () => erase(before),
              left: () => move(pos === before.end ? before.start : before.end),
            }
          : {}),
        ...(after
          ? { delete: () => erase(after), right: () => move(after.end) }
          : {}),
      },
      { when: "always", overFocused: true },
    );
  });
  return {
    attach: (ref: InputRef) => {
      input = ref;
    },
    focus: (active: boolean) => {
      focused.set(active);
      armed.set(undefined);
    },
    compose: (active: boolean) => {
      composing.set(active);
      armed.set(undefined);
    },
    changed: (value: string) => {
      armed.set(undefined);
      if (!focused()) cursor.set({ start: value.length, end: value.length });
    },
    place: (at: number) => {
      input?.focus();
      move(at);
    },
    caret: () => cursor()?.end,
    armed,
    select,
    composing,
  };
}
