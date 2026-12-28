import { inspirationCards, parseNote } from "../core/inspiration";
import { computed, effect, signal } from "nsh";
import { validLabel } from "../core/sparkMedia";
import { independentTag, setIndependentTag, noteTags, type Card } from "../core/cards";
import { createCards } from "./cards";

export const withoutTag = (text: string) =>
  text.replace(/(^|\s)#[^#\s]+(?=\s|$)/u, "$1").trim();

function counts(rows: Card[]) {
  const all = new Map<string, number>();
  for (const card of rows) {
    for (const tag of noteTags(card)) all.set(tag, (all.get(tag) ?? 0) + 1);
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
  const auditing = signal(false);
  const rows = computed(() => {
    const shared = auditing() ? new Set(session.data().inspirations) : null;
    return cards
      .results()
      .filter((c) => !shared || shared.has(c))
      .reverse()
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (b.sparkUpdated ?? 0) - (a.sparkUpdated ?? 0),
      );
  });
  const tabs = computed(() => counts(rows()));
  const popular = computed(() => {
    const pool = auditing() ? session.data().inspirations : cards.global()
      ? inspirationCards(session.data())
      : session.b().cards;
    return counts(pool.filter((c) => c.kind === "灵感" && !c.removed))
      .filter(([tag]) => tag && !/[#\s]/u.test(tag))
      .sort((a, b) => b[1] - a[1]);
  });
  const tab = () =>
    tabs().some(([name]) => name === category()) ? category() : null;
  const filtered = computed(() => {
    const name = tab();
    return name === null
      ? rows()
      : rows().filter((c) => noteTags(c).includes(name));
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let composing = false;
  function compose(value: boolean) {
    composing = value;
    if (timer !== undefined) clearTimeout(timer);
    timer = value ? undefined : setTimeout(commit, 600);
  }
  let editorBook: ReturnType<typeof session.b> | undefined;
  function commit() {
    if (editorBook && editorBook !== session.b()) { cards.selected.set(null); return; }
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
    else {
      const next = !cards.global();
      auditing.set(false);
      cards.global.set(next);
    }
  }
  function edit(card: Card) {
    finish();
    if (!rows().includes(card)) return;
    editorBook = session.b();
    cards.selected.set(card);
    draft.set(card.content);
    message.set("");
  }
  function remove(card: Card) {
    finish();
    if (!rows().includes(card)) return;
    cards.selected.set(card);
    cards.toggle();
    message.set(card.removed ? "已移至废稿" : "已恢复灵感");
  }
  // Keep the removal visible across list remounts until both copies are saved.
  const clearing = signal(new Set<Card>());
  effect(() => {
    if (session.status() === "已保存" && clearing().size)
      clearing.set(new Set<Card>());
  });
  function retryLabel(card: Card) {
    if (clearing().has(card) && session.failed() && session.ready())
      session.edit(() => {});
  }
  function editLabel(card: Card) {
    finish();
    const owner = session.b(), before = independentTag(card), body = card.content;
    const stamp = card.sparkUpdated;
    const valid = () => !!before && owner === session.b() && session.ready() &&
      !card.removed && rows().includes(card) && !auditing() &&
      independentTag(card) === before && card.content === body && card.sparkUpdated === stamp;
    function apply(value: string | null) {
      if (!valid()) return false;
      const next = value === null ? "" : value.trim();
      if (value !== null && !validLabel(next)) {
        message.set("请输入 1–500 字符的单行标签，或选择移除独立标签");
        return false;
      }
      if (next === before) return true;
      session.edit(() => {
        setIndependentTag(card, next);
        card.sparkUpdated = Date.now();
      });
      if (value === null) clearing.set(new Set([...clearing(), card]));
      if (!rows().includes(card)) cards.query.set("");
      if (!filtered().includes(card)) category.set(null);
      return true;
    }
    return {before,valid,apply};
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
    editLabel, clearing, retryLabel,
    auditing,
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
