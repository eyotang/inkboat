import { signal, computed, effect, cleanup, untracked } from "nsh";
import {
  bookIndex,
  searchMatches,
  adjacentMatch,
  unchanged,
  prepareMatches,
  replacementRange,
  applyMatches,
  matchOffsets,
  protectedChapter,
  type Batch,
  type BookMatches,
} from "../core/bookFind";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { createManuscript } from "./manuscript";
import type { createClosing } from "./closing";
import type { Selection } from "./selection";
import { snapshot } from "../core/library";

export function createFindReplace(
  session: Session,
  nav: Navigation,
  manuscript: ReturnType<typeof createManuscript>,
  closing: ReturnType<typeof createClosing>,
  selection: Selection,
  blocked: () => boolean,
) {
  const { c, b, ready, failed, repo, edit, data } = session;
  type Chapter = ReturnType<typeof c>;
  const visible = signal(false),
    query = signal(""),
    replacement = signal(""),
    notice = signal("");
  const result = signal<BookMatches | null>(null),
    pending = signal<Batch | null>(null);
  const busy = signal<"搜索中" | "替换中" | "">(""),
    cursor = signal(0);
  const jumpTarget = signal<ReturnType<typeof selection.current>>(null);
  effect(() => {
    const target = jumpTarget();
    if (!target) return;
    const current = selection.current();
    if (
      !current ||
      current.chapter !== target.chapter ||
      current.body !== target.body ||
      current.start !== target.start ||
      current.end !== target.end
    )
      jumpTarget.set(null);
  });
  const placement = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const origin = signal<{ x: number; y: number } | null>(null);
  let version = 0,
    focusInput: (() => void) | undefined,
    measure: (() => Promise<{ x: number; y: number } | null>) | undefined;
  const owner = computed(b),
    current = computed(c);
  const body = computed(() => c().body);
  const offsets = computed(() =>
    visible() ? matchOffsets(body(), query()) : [],
  );
  const index = computed(() =>
    Math.min(cursor(), Math.max(0, offsets().length - 1)),
  );
  const total = () => result()?.total ?? offsets().length;
  const group = () => result()?.groups.find((g) => g.chapter === c());
  const position = () =>
    result()
      ? group() && offsets().length
        ? group()!.first + Math.min(index() + 1, group()!.offsets.length)
        : 0
      : offsets().length
        ? index() + 1
        : 0;
  const stale = computed(
    () => visible() && !!result() && !unchanged(result()!, b()),
  );
  const protectedBody = computed(
    () =>
      visible() &&
      (session.access.contentLocked() || protectedChapter(b(), c())),
  );
  const lockedMatch = (found: BookMatches) =>
    found.groups.some(({ chapter }) => session.access.contentLocked(chapter));
  const readOnly = () => failed() || protectedBody() || blocked();
  const canReplace = () =>
    !busy() &&
    !pending() &&
    !readOnly() &&
    query() !== replacement() &&
    !!query() &&
    !closing.composing();
  // Changing scope leaves the same match selected. Dropping its origin
  // would treat a programmatic find jump as a fresh manual selection.
  function leaveBook() {
    version++;
    result.set(null);
    pending.set(null);
    notice.set("");
    busy.set("");
  }
  function abandon() {
    jumpTarget.set(null);
    leaveBook();
  }
  function close() {
    // The dialog belongs to the writing session. Hiding it stops any scan
    // but preserves the last completed result until the book or term changes.
    version++;
    jumpTarget.set(null);
    pending.set(null);
    busy.set("");
    visible.set(false);
    origin.set(null);
  }
  function change(value: string) {
    if (value === query()) return;
    abandon();
    query.set(value);
    cursor.set(Math.min(cursor(), Math.max(0, offsets().length - 1)));
  }
  function open(prefill = false) {
    if (!ready() || nav.shelf() || !closing.flush() || pending()) return;
    const range = prefill ? selection.current() : null;
    if (range)
      change(range.body.slice(range.start, range.end).replace(/[\r\n]+/g, " "));
    nav.section.set("");
    nav.panel.set(false);
    nav.drawer.set(false);
    nav.typesetting.set(null);
    if (visible()) {
      focusInput?.();
      return;
    }
    visible.set(true);
    cursor.set(0);
    const token = version;
    void measure?.().then((point) => {
      if (visible() && token === version && point && !origin())
        origin.set(point);
    });
  }
  function toggle() {
    if (visible()) {
      if (!closing.composing() && !pending()) close();
    } else open();
  }
  // Enter the normal chapter search from a checked occurrence. Revalidate
  // after the editor flush, before dropping any existing search state.
  function showMatch(term: string, start: number) {
    const chapter = c(),
      original = chapter.body;
    if (
      !ready() ||
      nav.shelf() ||
      pending() ||
      busy() ||
      !term ||
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !original.startsWith(term, start) ||
      !closing.flush() ||
      chapter !== c() ||
      original !== c().body
    )
      return false;
    const index = matchOffsets(original, term).indexOf(start);
    if (index < 0) return false;
    abandon();
    change(term);
    replacement.set("");
    open();
    if (!visible() || chapter !== c() || original !== c().body) return false;
    cursor.set(index);
    go(chapter, index);
    return true;
  }
  effect(() => {
    owner();
    untracked(() => {
      close();
      abandon();
      query.set("");
      replacement.set("");
    });
  });
  effect(() => {
    if (!ready() || nav.shelf()) {
      untracked(() => {
        close();
        abandon();
        query.set("");
        replacement.set("");
      });
    } else if (nav.panel() || nav.richVisible() || nav.section())
      untracked(close);
  });
  effect(() => {
    current();
    untracked(() => cursor.set(0));
  });
  cleanup(() => {
    version++;
  });
  function error(cause: unknown) {
    notice.set(
      cause instanceof Error ? cause.message : "操作失败，请检查当前章节",
    );
  }
  function go(chapter: Chapter, n: number, fromInput = false) {
    const target = b().chapters.indexOf(chapter),
      term = query(),
      token = version;
    if (target === -1 || !term || !closing.flush()) return;
    const jump = () => {
      if (
        !visible() ||
        version !== token ||
        chapter !== c() ||
        closing.composing()
      )
        return;
      const start = offsets()[n];
      if (start === undefined || !manuscript.locate(term, start, fromInput)) {
        notice.set("该匹配位置已变化，请重新搜索");
        return;
      }
      cursor.set(n);
      jumpTarget.set(selection.current());
      if (fromInput) focusInput?.();
    };
    if (chapter !== c()) {
      manuscript.selectChapter(target);
      // The rich host belongs to the next chapter only after it mounts.
      requestAnimationFrame(jump);
    } else jump();
  }
  async function search(replace = false) {
    if (
      !ready() ||
      !visible() ||
      !query() ||
      busy() ||
      pending() ||
      !closing.flush()
    )
      return false;
    const token = ++version,
      owner = b(),
      term = query(),
      value = replacement();
    const valid = () =>
      visible() &&
      version === token &&
      ready() &&
      owner === b() &&
      query() === term;
    busy.set(replace ? "替换中" : "搜索中");
    notice.set("");
    try {
      const saved = await repo.drain();
      if (!valid()) return false;
      if (failed() || saved.primary === "failed")
        throw Error(
          "当前章节尚未保存，请先处理后再" +
            (replace ? "替换全书" : "搜索全书"),
        );
      const { result: found, scan } = bookIndex(owner, term);
      for (let i = 0; i < found.revisions.length; i++) {
        if (i && i % 30 === 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (!valid()) return false;
        }
        scan(found.revisions[i]);
      }
      if (!unchanged(found, owner)) throw Error("正文已变化，请重新搜索");
      if (!replace) {
        result.set(found);
        return true;
      }
      if (!found.total) {
        result.set(found);
        notice.set("全书没有可替换的匹配项");
        return false;
      }
      if (lockedMatch(found))
        throw Error(
          "匹配章节中包含生成中、待确认或暂不可替换的正文，请先处理后再替换",
        );
      if (readOnly() || replacement() !== value)
        throw Error("替换范围已变化，请重新搜索确认");
      pending.set(prepareMatches(found, value));
      return true;
    } catch (e) {
      if (valid()) error(e);
      return false;
    } finally {
      if (token === version) busy.set("");
    }
  }
  async function navigate(dir: 1 | -1, fromInput = false) {
    if (!visible() || !query() || busy() || pending() || !closing.flush())
      return;
    if (!result()) {
      const count = offsets().length;
      if (count) go(c(), (index() + dir + count) % count, fromInput);
      return;
    }
    if (stale() && !(await search())) return;
    const found = result();
    const next = found && adjacentMatch(found, c(), index(), dir);
    if (next) go(next.chapter, next.index, fromInput);
  }
  async function select(chapter: Chapter) {
    if (busy() || pending()) return;
    if (stale() && !(await search())) return;
    if (result()?.groups.some((g) => g.chapter === chapter)) go(chapter, 0);
  }
  function replaceLocal(one: boolean) {
    if (!canReplace() || !visible() || !offsets().length || !closing.flush())
      return;
    try {
      const current = c(),
        i = index(),
        found = searchMatches(b(), query(), [current]);
      const batch = prepareMatches(found, replacement(), one ? i : undefined);
      const keep = data().preferences.copies;
      const next = batch.edits[0];
      const range = selection.caret();
      const starts = found.groups[0].offsets;
      const after =
        range &&
        replacementRange(
          range,
          one ? [starts[i]] : starts,
          query().length,
          replacement().length,
        );
      // Keep one native undo step for the whole local command, including
      // all inline marks. Whole-book commits remain separate from this stack.
      if (
        !manuscript.editDraft(() => {
          if (!unchanged(found, b(), [c()]) || current !== c())
            throw Error("该匹配位置已变化，请重新搜索");
          snapshot(
            current,
            one ? "单处替换前" : "本章替换前",
            Date.now(),
            keep,
          );
          manuscript.writeManual(
            current,
            next.body,
            undefined,
            next.rich ?? undefined,
          );
        }, after ?? undefined)
      )
        throw Error("当前正文暂不可替换，可继续查找。");
      cursor.set(one ? Math.min(i, Math.max(0, offsets().length - 1)) : 0);
      notice.set(one ? "" : "本章已替换 " + found.total + " 处");
    } catch (e) {
      error(e);
    }
  }
  async function commit() {
    const batch = pending();
    if (!batch || busy() || !visible() || !closing.flush()) return;
    pending.set(null);
    const token = ++version;
    busy.set("替换中");
    try {
      if (
        readOnly() ||
        lockedMatch(batch.result) ||
        batch.result.query !== query() ||
        batch.value !== replacement()
      )
        throw Error("替换范围已变化，请重新搜索确认");
      const keep = data().preferences.copies;
      edit(() => applyMatches(batch, b(), "全书替换前", keep));
      result.set(null);
      cursor.set(0);
      const saved = await repo.drain();
      if (token !== version) return;
      if (saved.primary === "failed")
        throw Error("替换尚未写入主文件，请先重试保存");
      notice.set(
        saved.copy === "failed"
          ? "主文件已保存，副本写入失败，请重试"
          : "已替换 " +
              batch.edits.length +
              " 章，共 " +
              batch.result.total +
              " 处。原文可在章节历史中恢复。",
      );
    } catch (e) {
      if (token === version) error(e);
    } finally {
      if (token === version) busy.set("");
    }
  }
  return {
    visible,
    jumpTarget,
    open,
    showMatch,
    close,
    toggle,
    query,
    change,
    replacement,
    notice,
    busy,
    pending,
    origin,
    placement,
    anchor: (fn: typeof measure) => {
      measure = fn;
      return () => {
        if (measure === fn) measure = undefined;
      };
    },
    attach: (fn: () => void) => {
      focusInput = fn;
      return () => {
        if (focusInput === fn) focusInput = undefined;
      };
    },
    search,
    navigate,
    select,
    replaceLocal,
    commit,
    stale,
    index,
    offsets,
    position,
    total,
    readOnly,
    canReplace,
    result,
    leaveBook,
  };
}
