import {
  book,
  captureVersion,
  write,
  snapshot,
  restore,
  move,
  splitTitle,
  type DocumentNode,
} from "../core/library";
import { cleanup, signal } from "nsh";
import { protectedHistory } from "../core/bookFind";
import type { createClosing } from "./closing";
import { appendChapter } from "../core/order";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import { recordHandEdit } from "../core/proseSamples";
import { digest } from "../exchange/archive";
const stamp = (text: string) => digest(new TextEncoder().encode(text));

export function createManuscript(
  {
    data,
    b,
    c,
    edit,
    ledger,
    canChangeBook,
    untouched,
    ready,
    failed,
    hasFiles,
    access,
    repo,
  }: Session,
  nav: Navigation,
  play: () => void,
  closing: ReturnType<typeof createClosing>,
  typed?: (before:string,after:string)=>void,
) {
  type Chapter = ReturnType<typeof c>;
  function canSave() {
    return ready() && !nav.shelf() && !closing.busy() && !closing.composing() &&
      !access.contentLocked();
  }
  function save() {
    if (canSave() && closing.flush() && canSave()) edit(() => {});
  }
  const restored = signal<Chapter | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(noticeTimer));
  function canRecover(target: Chapter) {
    return ready() && !failed() && !closing.composing() &&
      b().chapters.includes(target) && !access.contentLocked(target) &&
      !protectedHistory(b(),target);
  }
  function recover(index:number, target=c()) {
    if(!canRecover(target) || !Number.isInteger(index) || index<0 || index>=target.history.length)
      return false;
    const owner=b();
    scheduled.get(target)?.cancel();
    edit(()=>{
      restore(target,index,Date.now(),data().preferences.copies);
      owner.index=owner.chapters.indexOf(target);
    });
    const revision=repo.current();
    void repo.drain().then(result=>{
      if(result.revision!==revision || result.primary!=="saved" || result.copy!=="saved" ||
          c()!==target || nav.shelf()) return;
      clearTimeout(noticeTimer);
      restored.set(target);
      noticeTimer=setTimeout(()=>restored.set(null),1800);
    });
    return true;
  }
  const scheduled = new Map<Chapter, { cancel(): void; commit(): void }>();
  function schedule(target: Chapter) {
    scheduled.get(target)?.cancel();
    const owner = b(),
      body = target.body,
      format = target.formatted;
    let timer = setTimeout(commit, 160);
    function cancel() {
      clearTimeout(timer);
      scheduled.delete(target);
    }
    function commit() {
      if (closing.composing()) {
        timer = setTimeout(commit, 160);
        return;
      }
      cancel();
      if (
        !ready() ||
        failed() ||
        !data().books.includes(owner) ||
        !owner.chapters.includes(target) ||
        body !== target.body ||
        format !== target.formatted
      )
        return;
      const candidate = {
        ...target,
        formats: target.formats?.slice(),
        versionMeta: target.versionMeta?.slice(),
      };
      if (!captureVersion(candidate, Date.now(), data().preferences.copies))
        return;
      // Small hosts keep the primary and its backup in a shared 5 MiB store.
      // An optional snapshot must never displace a saved draft.
      if (!hasFiles) {
        const current = data();
        const bytes = new TextEncoder().encode(
          JSON.stringify(current, (_, v) => (v === target ? candidate : v)),
        );
        if (bytes.length * 2 > 4_900_000) return;
      }
      edit(() => {
        target.history = candidate.history;
        target.formats = candidate.formats;
        target.versionMeta = candidate.versionMeta;
        delete target.restoredMark;
      });
    }
    scheduled.set(target, { cancel, commit });
  }
  cleanup(
    closing.beforeLeave(() => {
      for (const { commit } of scheduled.values()) commit();
      return true;
    }),
  );
  cleanup(() => {
    for (const { cancel } of scheduled.values()) cancel();
  });
  type Editor = {
    focus(restoreCaret?: boolean): void;
    transaction(change: () => void, after?: { start: number; end: number }): boolean;
    insert(text: string, kind?: "ai"): boolean;
    locate(text: string, offset?: number, keepFocus?: boolean): boolean;
  };
  let editor: Editor | undefined;
  function attach(target: Editor) {
    editor = target;
    return () => {
      if (editor === target) editor = undefined;
    };
  }
  function selectBook(index: number) {
    if (index !== data().index && !canChangeBook()) return;
    edit(() => {
      data().index = index;
    });
    nav.enter();
  }
  function newBook() {
    if (!canChangeBook()) return;
    edit(() => {
      if (untouched()) delete data().starterId;
      else data().index = data().books.push(book(data().books.length + 1)) - 1;
    });
    nav.enter();
    nav.section.set("设定");
  }
  function selectChapter(index: number) {
    edit(() => {
      b().index = index;
    });
    nav.drawer.set(false);
    nav.section.set("");
    nav.panel.set(false);
  }
  function newChapter(volume?: string) {
    if (access.structureLocked()) return;
    edit(() => {
      if (!appendChapter(b(), volume)) return;
      c().created = Date.now();
      nav.panel.set(false);
      nav.query.set("");
      nav.drawer.set(false);
    });
  }
  function writeManual(
    target: ReturnType<typeof c>,
    value: string,
    source?: "key" | "paste" | "ai",
    formattedDoc?: DocumentNode,
  ) {
    if (target !== c() || access.contentLocked(target)) return;
    if (source === "key") typed?.(target.body,value);
    if (target.editOrigin)
      recordHandEdit(
        b(),
        target,
        value,
        source === "ai" ? undefined : source,
        stamp,
      );
    write(
      target,
      value,
      new Date(),
      source === "ai",
      source === "ai" ? undefined : source,
      (day, delta, textDelta) => ledger.record(b(), target, day, delta, textDelta),
      formattedDoc,
    );
    schedule(target);
    // Paragraph layout can submit plain text from the rich host. The input
    // source decides sound feedback independently of the stored format.
    if (source === "key") play();
  }
  return {
    canSave,
    save,
    attach,
    editDraft: (change: () => void, after?: { start: number; end: number }) =>
      !access.contentLocked() && !!editor?.transaction(change, after),
    focus: () => editor?.focus(),
    resume: () => editor?.focus(true),
    insert: (text: string, kind?: "ai") =>
      !access.actionLocked() && (editor?.insert(text, kind) ?? false),
    locate: (text: string, offset?: number, keepFocus?: boolean) =>
      editor?.locate(text, offset, keepFocus) ?? false,
    writeManual,
    selectBook,
    newBook,
    selectChapter,
    newChapter,
    setBook: (key: "name" | "notes", value: string) =>
      edit(() => {
        b()[key] = value;
      }),
    setChapter: (key: "title" | "volume", value: string) => {
      if (key === "title" ? access.contentLocked() : access.structureLocked())
        return;
      edit(() => {
        c()[key] = value;
      });
    },
    rename: (value: string) => {
      if (access.structureLocked()) return;
      edit(() => {
        const prefix = splitTitle(c().title).number;
        c().title = prefix ? prefix + "　" + value : value;
      });
    },
    input: (value: string, source?: "key" | "paste" | "ai") => {
      if (access.contentLocked()) return;
      edit(() => {
        writeManual(c(), value, source);
        if (source === undefined) play();
      });
    },
    reorder: (direction: 1 | -1, volume = false) => {
      if (!access.structureLocked()) edit(() => move(b(), direction, volume));
    },
    keep: (target = c()) => {
      if (!canRecover(target)) return;
      edit(() =>
        snapshot(target, "手动快照", Date.now(), data().preferences.copies),
      );
    },
    recover,
    restored,
  };
}
