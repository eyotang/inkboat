import { cleanup, computed, effect, signal } from "nsh";
import { checkSection, sectionAt, type Section } from "../core/sections";
import { directoryGroups } from "../core/directorySearch";
import type { SortMode } from "../core/directoryOrder";
import type { ApplicationState } from "./application";
import { createSections } from "./sections";

type Point = { x: number; y: number };
type Menu = {
  kind: "volume" | "chapter" | "sort" | "files";
  index: number;
  point: Point;
  revision: number;
  owner: ReturnType<ApplicationState["session"]["b"]>;
  item?: Section;
};
export function createWritingDirectory(app: ApplicationState) {
  const { session, order, navigation: nav, closing } = app;
  const { b, c, edit, repo } = session;
  const locked = session.access.structureLocked;
  const { query } = nav;
  const groups = computed(() => directoryGroups(b(), query()));
  const picked = signal<string | undefined>(undefined);
  const closed = signal<string[]>([]);
  const sections = createSections(session, closing.composing, reveal);
  const menu = signal<Menu | null>(null);
  const notice = signal("");
  const editing = signal<Section | null>(null);
  const name = signal("");
  let autoTitle: ReturnType<typeof setTimeout> | undefined;
  let initial = "",
    timer: ReturnType<typeof setTimeout> | undefined;
  const target = () => editing()?.rows[0].chapter;
  const volume = () =>
    picked() ?? b().chapters[b().index]?.volume ?? order.volumes().at(-1);
  let current = c(),
    book = b();
  function notify(message: string) {
    notice.set(message);
    clearTimeout(timer);
    timer = setTimeout(() => notice.set(""), 3500);
    return false;
  }
  function reveal(name: string) {
    query.set("");
    expand(name);
  }
  function expand(name: string) {
    if (closed().includes(name)) closed.set(closed().filter((v) => v !== name));
  }
  function collapsed(name: string) {
    return !query().trim() && closed().includes(name);
  }
  function cancel() {
    if (!closing.composing()) editing.set(null);
  }
  function finish() {
    const item = editing();
    if (!item) return true;
    if (closing.composing()) return notify("请先完成输入法组词");
    if (locked()) {
      cancel();
      return true;
    }
    const value = name().trim();
    if (!value || value === initial) {
      cancel();
      return true;
    }
    if (!session.ready() || session.failed())
      return notify("请先重试保存，再操作目录");
    const chapter = item.rows[0].chapter;
    if (chapter.title !== initial || checkSection(b(), item, value))
      return notify("章节已变化，按 Esc 取消改名后重试");
    cancel();
    edit(() => (chapter.title = value));
    return true;
  }
  cleanup(
    closing.beforeLeave(
      () =>
        !order.info.open() &&
        !sections.view() &&
        !app.bookTransfer.mode() &&
        finish(),
    ),
  );
  cleanup(() => {
    clearTimeout(timer);
    clearTimeout(autoTitle);
    order.info.close();
  });
  function allowed(structural = true) {
    if (closing.composing()) return notify("请先完成输入法组词");
    if (closing.busy() || !session.ready()) return notify("请等待保存检查完成");
    if (structural && locked()) return notify("请先暂停生成，再修改目录");
    if (!finish()) return false;
    if (
      session.failed() &&
      (structural || !session.status().includes("副本写入失败"))
    )
      return notify("请先重试保存，再操作目录");
    return true;
  }
  function begin(index: number) {
    if (!allowed()) return;
    const item = sectionAt(b(), "chapter", index);
    if (!item) return;
    if (item.rows[0].chapter.step)
      return notify("请先完成或跳过相关章节的逐章队列");
    initial = item.rows[0].chapter.title;
    name.set(initial);
    editing.set(item);
  }
  let pressed: ReturnType<typeof c> | undefined,
    at = 0;
  // A paused job may resume with a menu or a file picker still open. Never
  // commit a pending rename on blur, or let a stale pick append chapters.
  effect(() => {
    if (!locked()) return;
    clearTimeout(autoTitle);
    pressed = undefined;
    if (menu()?.kind === "sort") menu.set(null);
    if (app.bookTransfer.destination() && !app.bookTransfer.imported())
      app.bookTransfer.close();
    if (closing.composing()) return;
    if (editing()) cancel();
    if (order.info.open()) order.info.close();
    if (sections.view() === "manage" || sections.view() === "delete")
      sections.close();
  });
  function select(index: number, click = false) {
    if (!allowed(false)) return;
    const chapter = b().chapters[index];
    if (!chapter) return;
    const double =
      click &&
      !locked() &&
      nav.wide() &&
      pressed === chapter &&
      current === chapter &&
      Date.now() - at < 380;
    pressed = click ? chapter : undefined;
    at = Date.now();
    picked.set(undefined);
    expand(chapter.volume);
    if (double) {
      pressed = undefined;
      begin(index);
    } else app.manuscript.selectChapter(index);
  }
  effect(() => {
    const next = c();
    if (book !== b() || current !== next) {
      if (book !== b()) {
        closed.set([]);
        book = b();
      }
      current = next;
      picked.set(undefined);
      expand(current.volume);
    } else if (picked() !== undefined && !order.volumes().includes(picked()!))
      picked.set(undefined);
  });
  function toggle(name: string) {
    if (!allowed(false)) return;
    picked.set(name);
    if (collapsed(name)) expand(name);
    else if (!query().trim()) closed.set([...closed(), name]);
  }
  function add(volume = picked()) {
    if (locked() || !allowed(false)) return;
    app.manuscript.newChapter(volume);
    picked.set(undefined);
    reveal(c().volume);
    nav.enter();
    // Wait for the native editor to finish switching focus. A quick first
    // keystroke, selection change or popup must never be interrupted.
    clearTimeout(autoTitle);
    const created = c(),
      revision = repo.current();
    if (nav.wide() && b().chapters.length)
      autoTitle = setTimeout(() => {
        if (
          c() === created &&
          !created.body &&
          repo.current() === revision &&
          !session.failed() &&
          !closing.composing() &&
          nav.visible() &&
          !nav.panel() &&
          !nav.section() &&
          !menu() &&
          !order.info.open() &&
          !sections.view() &&
          !app.bookTransfer.mode() &&
          !locked() &&
          !query() &&
          !editing() &&
          picked() === undefined
        )
          begin(b().index);
      }, 85);
  }
  function create() {
    if (allowed()) order.info.show();
  }
  function manage(kind: Section["kind"], index: number, remove = false) {
    if (!allowed()) return;
    if (!sectionAt(b(), kind, index)) return notify("请先选择一个章节或分卷");
    sections.open(kind, index);
    if (remove) sections.view.set("delete");
  }
  function remove() {
    const selected = picked();
    if (selected !== undefined)
      manage("volume", order.volumes().indexOf(selected), true);
    else manage("chapter", b().index, true);
  }
  function show(kind: Menu["kind"], index: number, point: Point) {
    if (!allowed(kind === "sort")) return;
    const item =
      kind === "volume" || kind === "chapter"
        ? sectionAt(b(), kind, index)
        : undefined;
    menu.set({
      kind,
      index,
      item,
      point,
      revision: repo.current(),
      owner: b(),
    });
  }
  function act(run: (entry: Menu) => void, readOnly = false) {
    const entry = menu();
    menu.set(null);
    if (!entry || !allowed(!readOnly)) return;
    // A stream can save between opening a menu and selecting Export or
    // History. Verify the actual rows for those actions, not a word count.
    if (
      entry.owner !== b() ||
      (entry.revision !== repo.current() && (!readOnly || !sameSection(entry)))
    )
      return notify("目录已变化，请重新选择");
    run(entry);
  }
  function sameSection({ item, index }: Menu) {
    if (!item) return true;
    const current = sectionAt(b(), item.kind, index);
    return (
      current?.volume === item.volume &&
      current.rows.length === item.rows.length &&
      current.rows.every(
        (row, i) =>
          row.at === item.rows[i].at && row.chapter === item.rows[i].chapter,
      )
    );
  }
  function history(index: number) {
    const target = b().chapters[index];
    if (target && closing.flush() && b().chapters[index] === target)
      nav.openHistory(target);
  }
  function drop(kind: Section["kind"], index: number, value: unknown) {
    if (!allowed()) return;
    const target =
      kind === "volume" ? order.volumes()[index] : b().chapters[index]?.volume;
    if (order.drop(kind, index, value, true)) {
      if (target !== undefined) expand(target);
      picked.set(undefined);
    } else if (order.message()) notify(order.message());
  }
  function sort(mode: SortMode) {
    if (order.sort(mode, volume())) expand(c().volume);
    notify(order.message());
  }
  function exportRows(item?: Section) {
    if (item && !item.rows.length) return notify("当前卷暂无章节可导出");
    app.bookTransfer.open(b());
    if (item) {
      app.bookTransfer.selectFormat("TXT", true);
      app.bookTransfer.selected.set(new Set(item.rows.map((r) => r.at)));
    }
  }
  return {
    locked,
    groups,
    picked,
    notice,
    notify,
    volume,
    collapsed,
    toggle,
    expand,
    reveal,
    sections,
    allowed,
    manage,
    remove,
    editing,
    name,
    target,
    begin,
    finish,
    cancel,
    select,
    add,
    create,
    menu,
    show,
    act,
    history,
    drop,
    sort,
    exportRows,
  };
}
export type WritingDirectory = ReturnType<typeof createWritingDirectory>;
