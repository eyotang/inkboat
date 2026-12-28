import { computed, signal, effect } from "nsh";
import { noteTags, type Card } from "../core/cards";
import {
  newInspiration,
  parseNote,
  recentInspirations,
  reviseInspiration,
} from "../core/inspiration";
import type { Session } from "./session";

type Draft = {
  book: ReturnType<Session["b"]>;
  card: Card | null;
  original: string;
  text: string;
  adding: boolean;
};

export function createQuickNote({ b, data, edit, ready }: Session) {
  const recent = computed(() => recentInspirations(data()));
  // The blur-save field always edits this book. Shared cards remain in
  // the library view and require an explicit action to create.
  const latest = computed(
    () => recent().find((card) => b().cards.includes(card)) ?? null,
  );
  const tags = computed(() => [
    ...new Set(
      recent()
        .flatMap(noteTags)
        .filter(Boolean),
    ),
  ]);
  const pending = signal<Draft | null>(null);
  const draft = () => (pending()?.book === b() ? pending() : null);
  const composing = signal(false);
  effect(() => {
    if (pending() && pending()!.book !== b()) {
      pending.set(null);
      composing.set(false);
    }
  });
  const message = signal("");
  const value = () => draft()?.text ?? latest()?.content ?? "";
  const adding = () => !!draft()?.adding;
  function start() {
    if (draft()) return;
    const card = latest(),
      original = card?.content ?? "";
    pending.set({ book: b(), card, original, text: original, adding: false });
  }
  function change(text: string) {
    if (!ready()) return;
    start();
    message.set("");
    pending.set({ ...draft()!, text });
  }
  function commit() {
    if (composing()) return false;
    const entry = draft();
    if (!entry) return true;
    if (!ready()) return false;
    const { card, text, original } = entry;
    const next = parseNote(text);
    if (!next.content || next.value === parseNote(original).value) {
      pending.set(null);
      return true;
    }
    if (next.content.length > 300) {
      message.set("内容请控制在300字以内");
      pending.set(null);
      return true;
    }
    const owner = entry.book;
    if (owner !== b()) return false;
    const current =
      card &&
      owner.cards.includes(card) &&
      !card.removed &&
      card.kind === "灵感" &&
      card.content === original;
    edit(() => {
      if (card && current) {
        reviseInspiration(card, next.value);
        if (card.syncJot) owner.jot = card.content;
      } else {
        owner.cards.push(newInspiration(next.value));
      }
    });
    message.set(
      current
        ? "已更新灵感"
        : card
          ? "原便签已变化，已另存为新灵感"
          : "已保存灵感",
    );
    pending.set(null);
    return true;
  }
  function add() {
    if (!ready() || composing()) return false;
    if (adding()) return true;
    if (!commit()) return false;
    pending.set({
      book: b(),
      card: null,
      original: "",
      text: "",
      adding: true,
    });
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
