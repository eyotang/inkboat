import { signal, computed } from "nsh";
import { findCards, shiftCard, type Card, type Kind } from "../core/cards";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { createAssistant } from "./assistant";

export function createCards(
  { b, c, edit, ready }: Session,
  nav: Navigation,
  assistant: ReturnType<typeof createAssistant>,
) {
  const kind = signal<Kind>("大纲"),
    query = signal(""),
    removed = signal(false);
  const selected = signal<Card | null>(null);
  const active = () =>
    b().cards.find(
      (x) => x === selected() && x.kind === kind() && x.removed === removed(),
    );
  const editing = computed<boolean>(() => !!active());
  const results = () => findCards(b().cards, kind(), query(), removed());
  function show(value: Kind) {
    nav.enter();
    nav.section.set("参考");
    kind.set(value);
    query.set("");
    selected.set(null);
    removed.set(false);
  }
  function add() {
    edit(() => {
      const card = { kind: kind(), title: "", content: "", removed: false };
      b().cards.push(card);
      selected.set(card);
      query.set("");
      removed.set(false);
    });
  }
  function update(key: "title" | "content", value: string) {
    const card = active();
    if (!card || card.removed) return;
    edit(() => {
      card[key] = value;
    });
  }
  function toggle() {
    const card = active();
    if (!card) return;
    edit(() => {
      card.removed = !card.removed;
    });
    selected.set(null);
  }
  function move(step: 1 | -1) {
    const card = active();
    if (card) edit(() => shiftCard(b().cards, card, step));
  }
  function compose(text: string, selection = false) {
    if (!selection) assistant.selection.reset();
    if (!ready()) return;
    nav.enter();
    assistant.review(null);
    assistant.idea.set(text);
    nav.section.set("模型草稿");
  }
  function shortcut(word: boolean) {
    if (!ready() || nav.shelf() || nav.panel() || nav.richVisible()) return;
    if (word) show("词库");
    else compose(assistant.selection.capture(), true);
  }
  return {
    kind,
    query,
    removed,
    selected,
    active,
    editing,
    results,
    show,
    add,
    update,
    toggle,
    move,
    shortcut,
    compose,
  };
}
