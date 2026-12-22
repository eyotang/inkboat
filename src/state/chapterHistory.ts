import { signal, cleanup, keymap, computed } from "nsh";
import type { ApplicationState } from "./application";
import { sortedVersions } from "../core/chapterVersions";
import { activeFormat, sameJson } from "../core/library";
import { protectedHistory } from "../core/bookFind";

export function createChapterHistory(app: ApplicationState) {
  const { session, navigation } = app;
  const { ready, failed, data } = session;
  const owner = session.b();
  const target = navigation.historyTarget() ?? session.c();
  // Resolve the chapter once. Directory reordering must not retarget a pending restore.
  const c = () => {
    data();
    return target;
  };
  cleanup(() => {
    if (navigation.historyTarget() === target)
      navigation.historyTarget.set(null);
  });
  const versions = computed(() => sortedVersions(c()));
  const input = signal(""),
    comparing = signal(false);
  const selected = () => (input() === "" ? 0 : Number(input()) - 1);
  const current = () => versions()[selected()];
  // The newest automatic snapshot often already equals the editor. The
  // shortcut must still find the previous draft, including formatting edits.
  const previous = computed(() => {
    const draft = c(),
      format = activeFormat(draft);
    return versions().findIndex(
      ({ body, meta, index }) =>
        body !== draft.body ||
        (meta?.title || draft.title) !== draft.title ||
        !sameJson(draft.formats?.[index] ?? null, format),
    );
  });
  const pending = signal<{
    body: string;
    title: string;
    history: typeof target.history;
    format: typeof target.formatted;
    position: number;
  } | null>(null);
  const confirm = () => {
    const choice = pending();
    return (
      !!choice &&
      choice.position === selected() &&
      !locked() &&
      choice.body === c().body &&
      choice.title === c().title &&
      choice.history === c().history &&
      choice.format === c().formatted
    );
  };
  const generating = () =>
    app.workflow.contentLocked(c(), owner) || app.queue.busy();
  const protectedDraft = () => protectedHistory(owner, c());
  const locked = () =>
    !ready() ||
    owner !== session.b() ||
    !owner.chapters.includes(target) ||
    failed() ||
    app.closing.composing() ||
    generating() ||
    protectedDraft();
  const close = () => app.navigation.section.set("");
  const cancel = () => pending.set(null);
  cleanup(
    keymap.bind(
      { escape: () => (confirm() ? cancel() : close()) },
      { when: "always", overFocused: true },
    ),
  );
  function select(value: string) {
    cancel();
    input.set(value);
  }
  function request(i: number) {
    const before = data();
    if (locked() || !versions()[i] || !app.closing.flush() || before !== data())
      return;
    if (i !== selected()) select(String(i + 1));
    pending.set({
      body: target.body,
      title: target.title,
      history: target.history,
      format: target.formatted,
      position: i,
    });
  }
  function recover() {
    if (
      !confirm() ||
      locked() ||
      !app.closing.flush() ||
      !confirm() ||
      !current()
    )
      return;
    if (!app.manuscript.recover(current().index, target)) return;
    close();
    app.manuscript.focus();
  }

  function keep() {
    if (!locked() && app.closing.flush() && !locked()) {
      app.manuscript.keep(target);
      select("");
    }
  }
  return {
    c,
    versions,
    current,
    input,
    selected,
    previous,
    comparing,
    locked,
    generating,
    protectedDraft,
    close,
    cancel,
    confirm,
    request,
    recover,
    select,
    keep,
  };
}
