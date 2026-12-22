import { inspirationCards, parseNote } from "../core/inspiration";
import { computed, signal } from "nsh";
import { tagOf, type Card } from "../core/cards";
import { createCards } from "./cards";

export const withoutTag = (text: string) =>
  text.replace(/(^|\s)#[^#\s]+(?=\s|$)/u, "$1").trim();

function counts(rows: Card[]) {
  const all = new Map<string, number>();
  for (const card of rows) {
    const tag = tagOf(card.content);
    all.set(tag, (all.get(tag) ?? 0) + 1);
  }
  return [...all.entries()];
}

// The page and the writing side panel share the library and card commands,
// but each owns its search, selected card and scope.
export function createInspiration(...args: Parameters<typeof createCards>) {
  const [session] = args;
  const cards = createCards(...args);
  cards.kind.set("灵感");
  cards.global.set(true);
  const category = signal<string | null>(null);
  const limit = signal(16);
  const draft = signal("");
  const message = signal("");
  const rows = computed(() =>
    cards
      .results()
      .reverse()
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (b.sparkUpdated ?? 0) - (a.sparkUpdated ?? 0),
      ),
  );
  const tabs = computed(() => counts(rows()));
  const popular = computed(() => {
    const pool = cards.global()
      ? inspirationCards(session.data())
      : session.b().cards;
    return counts(pool.filter((c) => c.kind === "灵感" && !c.removed))
      .filter(([tag]) => tag)
      .sort((a, b) => b[1] - a[1]);
  });
  const tab = () =>
    tabs().some(([name]) => name === category()) ? category() : null;
  const filtered = computed(() => {
    const name = tab();
    return name === null
      ? rows()
      : rows().filter((c) => tagOf(c.content) === name);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let composing = false;
  function compose(value: boolean) {
    composing = value;
    if (timer !== undefined) clearTimeout(timer);
    timer = value ? undefined : setTimeout(commit, 600);
  }
  function commit() {
    if (composing) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const card = cards.active();
    const next = parseNote(draft());
    if (
      !card ||
      draft() === card.content ||
      !next.content ||
      card.content === next.value
    )
      return;
    cards.update("content", next.value);
    // A changed tag or search match should not unmount a focused inline editor.
    if (!rows().includes(card)) cards.query.set("");
    if (!filtered().includes(card)) category.set(null);
  }
  function change(text: string) {
    draft.set(text);
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(commit, 600);
  }
  function finish() {
    commit();
    if (!cards.editing()) return;
    const text = draft();
    if (!withoutTag(text)) message.set("内容不能为空，已保留原稿");

    cards.selected.set(null);
  }
  function choose(name: string | null) {
    finish();
    category.set(name);
    limit.set(16);
  }
  function search(value: string) {
    choose(null);
    cards.query.set(value);
  }
  function scope(trash: boolean) {
    search("");
    if (trash) cards.removed.set(!cards.removed());
    else cards.global.set(!cards.global());
  }
  function edit(card: Card) {
    finish();
    cards.selected.set(card);
    draft.set(card.content);
    message.set("");
  }
  function remove(card: Card) {
    finish();
    cards.selected.set(card);
    cards.toggle();
    message.set(card.removed ? "已移至废稿" : "已恢复灵感");
  }
  function pin(card: Card) {
    finish();
    if (!rows().includes(card) || card.removed) return;
    session.edit(() => {
      card.pinned = !card.pinned;
    });
  }
  return {
    cards,
    rows,
    hot: () => popular().slice(0, 8),
    tags: () =>
      tabs()
        .map(([name]) => name)
        .filter(Boolean),
    compose,
    tabs,
    tab,
    filtered,
    limit,
    draft,
    message,
    finish,
    change,
    choose,
    search,
    scope,
    edit,
    remove,
    pin,
  };
}
