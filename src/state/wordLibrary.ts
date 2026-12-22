import { signal, computed, effect, cleanup } from "nsh";
import {
  listWordLibrary,
  saveCommonWord,
  removeCommonWord,
  type WordLibraryEntry,
} from "../core/wordLibrary";
import type { Session } from "./session";
import type { Selection } from "./selection";

export function createWordLibrary(session: Session, selection: Selection) {
  const { b, c, ready, failed, edit, provenance } = session;
  type Book = ReturnType<typeof b>;
  type Chapter = ReturnType<typeof c>;
  type Caret = { x: number; y: number; height: number };
  // The sidebar can change the page origin without moving the text caret.
  type Origin = () => { x: number; y: number };
  let location:
    | { book: Book; chapter: Chapter; point: Caret; origin: Origin }
    | undefined;
  function setCaret(point: Caret, origin: Origin) {
    location = { book: b(), chapter: c(), point, origin };
  }
  function caret() {
    if (location?.book !== b() || location.chapter !== c()) return null;
    const { point, origin } = location,
      base = origin();
    return { x: point.x + base.x, y: point.y + base.y, height: point.height };
  }
  type Target = {
    owner: Book;
    chapter: Chapter;
    body: string;
    rich: Chapter["rich"];
    formatted: Chapter["formatted"];
    range: ReturnType<Selection["caret"]>;
  };
  const anchor = signal<Target | null>(null);
  const note = signal<{ owner: Book; text: string } | null>(null);
  const message = () => (note()?.owner === b() ? note()!.text : "");
  let timer: number | undefined;
  function notify(text: string) {
    clearTimeout(timer);
    note.set(text ? { owner: b(), text } : null);
    if (text) timer = setTimeout(() => note.set(null), 3200);
  }
  cleanup(() => clearTimeout(timer));
  const entries = computed(() => {
    const owner = b();
    return ready()
      ? listWordLibrary(owner.cards, (card) => provenance.allowed(owner, card))
      : [];
  });
  function close() {
    anchor.set(null);
  }
  function valid(target: Target) {
    return (
      ready() &&
      !session.access.actionLocked() &&
      target.owner === b() &&
      target.chapter === c() &&
      target.body === c().body &&
      target.rich === c().rich &&
      target.formatted === c().formatted
    );
  }
  const visible = () => {
    const current = anchor();
    return !!current && valid(current);
  };
  effect(() => {
    const target = anchor();
    if (target && !valid(target)) close();
  });
  function open() {
    if (anchor()) {
      close();
      return;
    }
    if (!ready() || session.access.actionLocked()) return;
    const chapter = c();
    notify("");
    anchor.set({
      owner: b(),
      chapter,
      body: chapter.body,
      rich: chapter.rich,
      formatted: chapter.formatted,
      range: selection.caret(),
    });
  }
  function update(owner: Book, change: () => void, success: string) {
    if (!ready() || owner !== b()) return false;
    if (failed()) {
      notify("请先重试保存");
      return false;
    }
    try {
      edit(change);
      notify(success);
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : "词库更新失败");
      return false;
    }
  }
  function save(owner: Book, text: string, entry?: WordLibraryEntry) {
    return update(
      owner,
      () =>
        saveCommonWord(owner.cards, text, entry, (c) =>
          provenance.allowed(owner, c),
        ),
      "词条已保存",
    );
  }
  function remove(owner: Book, entry: WordLibraryEntry) {
    return update(
      owner,
      () =>
        removeCommonWord(owner.cards, entry, (c) =>
          provenance.allowed(owner, c),
        ),
      "",
    );
  }
  function addSelection() {
    const range = selection.current();
    if (!range) return false;
    const owner = b();
    return update(
      owner,
      () =>
        saveCommonWord(
          owner.cards,
          range.body.slice(range.start, range.end),
          undefined,
          (c) => provenance.allowed(owner, c),
        ),
      "已加入本书词库",
    );
  }
  function insert(
    entry: WordLibraryEntry,
    apply: (text: string) => boolean,
    quick = false,
  ) {
    if (
      session.access.actionLocked() ||
      (quick && !visible()) ||
      !entries().includes(entry)
    ) {
      if (quick) close();
      notify("正文状态已变化，请重新取词");
      return false;
    }
    const range = quick ? anchor()?.range : null;
    if (range) selection.mark(range);
    if (!apply(entry.text)) {
      notify("请先在可编辑的正文中定位光标");
      return false;
    }
    notify("");
    if (quick) close();
    return true;
  }
  return {
    visible,
    open,
    close,
    entries,
    save,
    remove,
    addSelection,
    insert,
    message,
    caret,
    setCaret,
  };
}
