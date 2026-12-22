import { computed, signal } from "nsh";
import { tagOf, type Card } from "../core/cards";
import {
  newInspiration,
  parseNote,
  recentInspirations,
  reviseInspiration,
} from "../core/inspiration";
import type { Session } from "./session";

type Draft = {
  card: Card | null;
  original: string;
  text: string;
  adding: boolean;
};

export function createQuickNote({ data, edit, ready }: Session) {
  const recent = computed(() => recentInspirations(data()));
  const latest = computed(() => recent()[0] ?? null);
  const tags = computed(() => [
    ...new Set(
      recent()
        .map((c) => tagOf(c.content))
        .filter(Boolean),
    ),
  ]);
  const draft = signal<Draft | null>(null);
  const composing = signal(false);
  const message = signal("");
  const value = () => draft()?.text ?? latest()?.content ?? "";
  const adding = () => !!draft()?.adding;
  function start() {
    if (draft()) return;
    const card = latest(),
      original = card?.content ?? "";
    draft.set({ card, original, text: original, adding: false });
  }
  function change(text: string) {
    if (!ready()) return;
    start();
    message.set("");
    draft.set({ ...draft()!, text });
  }
  function commit() {
    if (composing()) return false;
    const entry = draft();
    if (!entry) return true;
    if (!ready()) return false;
    const { card, text, original } = entry;
    const next = parseNote(text);
    if (!next.content || next.value === parseNote(original).value) {
      draft.set(null);
      return true;
    }
    if (next.content.length > 300) {
      message.set("内容请控制在300字以内");
      draft.set(null);
      return true;
    }
    const owner = card
      ? data().books.find((b) => b.cards.includes(card))
      : null;
    const current =
      card &&
      !card.removed &&
      card.content === original &&
      (owner || data().inspirations.includes(card));
    edit(() => {
      if (card && current) {
        reviseInspiration(card, next.value);
        if (owner && card.syncJot) owner.jot = card.content;
      } else {
        // A parallel panel may have edited or removed the original. Preserve
        // both contributions rather than overwriting the more recent edit.
        data().inspirations.push(newInspiration(next.value));
      }
    });
    message.set(
      current
        ? "已更新灵感"
        : card
          ? "原便签已变化，已另存为新灵感"
          : "已保存灵感",
    );
    draft.set(null);
    return true;
  }
  function add() {
    if (!ready() || composing()) return false;
    if (adding()) return true;
    if (!commit()) return false;
    draft.set({ card: null, original: "", text: "", adding: true });
    return true;
  }
  return {
    latest,
    tags,
    adding,
    composing,
    message,
    value,
    start,
    change,
    commit,
    add,
  };
}
