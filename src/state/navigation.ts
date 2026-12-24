import { chapterWords } from "../core/wordCount";
import type { Feature } from "../core/palette";
import { signal, computed, windowSize } from "nsh";
import { chapter, book, createVolume } from "../core/library";
import type { Session } from "./session";
export function createNavigation(
  { b, c, edit, ledger, access, data }: Session,
  storage: import("../persistence/ports").StoragePort,
  warn: () => void,
) {
  const railCollapsed = signal(false);
  const railKey = "home.railCollapsed";
  let revision = 0;
  let saving = storage
    .getItem(railKey)
    .then((value) => {
      if (!revision) railCollapsed.set(value === "1");
    })
    .catch(warn);
  function toggleRail() {
    const next = !railCollapsed();
    railCollapsed.set(next);
    const id = ++revision;
    saving = saving
      .then(() => storage.setItem(railKey, next ? "1" : "0"))
      .catch(() => {
        if (revision === id) warn();
      });
  }
  const query = signal("");
  const typesetting = signal<ReturnType<typeof chapter> | null>(null);
  const richVisible = computed<boolean>(
    () => !!typesetting() && typesetting() === c(),
  );
  const panel = signal(false),
    drawer = signal(false),
    buffer = signal(""),
    message = signal("");
  const shelf = signal(true);
  const settingsOpen = signal(false);
  const homePage = signal<Feature | "">("");
  const wide = () => windowSize().width >= 1100;
  const section = signal("");
  // The directory can preview a different chapter without navigating to it.
  const historyTarget = signal<ReturnType<typeof chapter> | null>(null);
  function openHistory(target = c()) {
    historyTarget.set(target);
    drawer.set(false);
    panel.set(false);
    typesetting.set(null);
    section.set("历史");
  }
  const visible = () => drawer() || (!drawerClosed() && wide());
  const drawerClosed = signal(false);
  const total = (x: ReturnType<typeof book>) =>
    x.chapters.reduce((n, y) => n + chapterWords(y, data().preferences), 0);
  function enter() {
    homePage.set("");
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
    if (access.structureLocked()) return;
    edit(() => {
      if (!createVolume(b(), volumeInput())) {
        volumeStatus.set("请输入未使用的卷名");
        return;
      }
      volumeStatus.set("已建立空卷");
      volumeInput.set("");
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
    query,
    historyTarget,
    openHistory,
    typesetting,
    richVisible,
    panel,
    drawer,
    buffer,
    message,
    shelf,
    settingsOpen,
    homePage,
    railCollapsed,
    toggleRail,
    leave: () => {
      ledger.reset();
      homePage.set("");
      shelf.set(true);
    },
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
    emptyVolumes,
    matches,
  };
}
export type Navigation = ReturnType<typeof createNavigation>;
