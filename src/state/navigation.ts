import { signal, computed, windowSize } from "nsh";
import { chapter, book, count, replace, createVolume } from "../core/library";
import type { Session } from "./session";
export function createNavigation({ b, c, data, edit, repo, ledger }: Session) {
  const version = signal("");
  const query = signal(""),
    replacement = signal("");
  const typesetting = signal<ReturnType<typeof chapter> | null>(null);
  const richVisible = computed<boolean>(
    () => !!typesetting() && typesetting() === c(),
  );
  const panel = signal(false),
    drawer = signal(false),
    buffer = signal(""),
    message = signal("");
  const shelf = signal(true);
  const wide = () => windowSize().width >= 1100;
  const section = signal("");
  const visible = () => drawer() || (!drawerClosed() && wide());
  const drawerClosed = signal(false);
  const total = (x: ReturnType<typeof book>) =>
    x.chapters.reduce((n, y) => n + count(y.body), 0);
  function enter() {
    shelf.set(false);
    section.set("");
    panel.set(false);
    drawer.set(false);
    query.set("");
  }
  function toggle(name: string) {
    drawer.set(false);
    typesetting.set(null);
    section.set(section() === name ? "" : name);
    panel.set(false);
  }
  const volumeInput = signal(""),
    volumeStatus = signal("");
  function addVolume() {
    edit(() => {
      if (!createVolume(b(), volumeInput())) {
        volumeStatus.set("请输入未使用的卷名");
        return;
      }
      volumeStatus.set("已建立空卷");
      volumeInput.set("");
    });
  }
  const replaceRequest = signal("");
  const replacementToken = () =>
    JSON.stringify([repo.current(), data().index, query(), replacement()]);
  function replaceBook() {
    if (!query()) return;
    if (replaceRequest() !== replacementToken()) {
      replaceRequest.set(replacementToken());
      return;
    }
    replaceRequest.set("");
    edit(() => {
      for (const item of b().chapters) replace(item, query(), replacement());
    });
  }
  const emptyVolumes = () =>
    (b().volumeNames ?? []).filter(
      (v) => !b().chapters.some((ch) => ch.volume === v),
    );
  const matches = () =>
    b()
      .chapters.map((item, i) => ({ item, i }))
      .filter(
        ({ item }) =>
          item.title.includes(query()) || item.body.includes(query()),
      );

  return {
    version,
    query,
    replacement,
    typesetting,
    richVisible,
    panel,
    drawer,
    buffer,
    message,
    shelf,
    leave: () => { ledger.reset(); shelf.set(true); },
    wide,
    section,
    visible,
    drawerClosed,
    total,
    enter,
    toggle,
    volumeInput,
    volumeStatus,
    addVolume,
    replaceRequest,
    replacementToken,
    replaceBook,
    emptyVolumes,
    matches,
  };
}
export type Navigation = ReturnType<typeof createNavigation>;
