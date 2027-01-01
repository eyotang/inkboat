import { cleanup, keymap } from "nsh";
import type { ApplicationState } from "./application";
import { searchFeatures, type Feature } from "../core/palette";

const pages: ReadonlySet<Feature> = new Set([
  "听书",
  "工作流建书",
  "工作流历史",
  "模型管理",
  "封面制作",
  "备份与恢复",
]);

export function launch(
  app: ApplicationState,
  title: Feature,
  fromHome = false,
  origin?: "rank",
) {
  const nav = app.navigation,
    palette = app.palette;
  if (!app.session.ready() || (nav.shelf() && !app.quickNote.commit())) return;
  const close = () => {
    if (palette.visible()) palette.toggle();
  };
  if (title === "设置") {
    if (!app.closing.flush()) return;
    if (!palette.detail()) close();
    nav.settingsOpen.set(true);
    return;
  }
  palette.feedbackContext.set(
    title === "问题反馈" && origin === "rank"
      ? app.charts.feedbackContext()
      : [],
  );
  if (fromHome && nav.shelf()) {
    nav.homePage.set("");
    if (pages.has(title)) {
      close();
      if (title === "工作流建书") app.plans.open.set(true);
      if (title === "封面制作" && !app.cover.opened()) app.cover.toggle();
      nav.homePage.set(title);
      return;
    }
  }
  if (title === "首页") {
    app.desk.focus.set(false);
    nav.leave();
    if (app.catalog.open()) app.catalog.toggle();
  } else if (
    (title === "灵感素材" && fromHome) ||
    (title === "提示词管理" && (fromHome || palette.text().includes("场景")))
  ) {
    if (!palette.visible()) palette.toggle();
    palette.fromHome.set(fromHome);
    palette.detail.set(title);
    return;
  } else if (
    title === "灵感素材" ||
    title === "提示词管理" ||
    title === "参考与素材"
  ) {
    app.desk.focus.set(false);
    nav.typesetting.set(null);
    app.cards.show(
      title === "灵感素材"
        ? "灵感"
        : title === "提示词管理"
          ? "提示词"
          : "大纲",
    );
    if (title === "提示词管理") app.cards.global.set(true);
  } else if (pages.has(title)) {
    app.desk.focus.set(false);
    nav.typesetting.set(null);
    nav.enter();
    if (title === "封面制作" && !app.cover.opened()) app.cover.toggle();
    if (title === "工作流建书") app.plans.open.set(true);
    if (!fromHome && (title === "模型管理" || title === "工作流建书")) {
      nav.section.set("模型草稿");
    } else {
      nav.section.set(title);
      nav.panel.set(true);
    }
  } else {
    if (title === "竞品拆书" || title === "Agent 写作") {
      app.studio.opened.set(true);
      const desk = app.studio.breakdown;
      if (title === "竞品拆书") {
        const q = fromHome ? "" : palette.text().trim();
        palette.studyWorkbench.set(
          desk.running() || (!fromHome && !q.includes("拆书历史")),
        );
        if (!desk.open()) desk.show();
        if (!desk.running())
          desk.change(
            /对比|节奏/.test(q)
              ? "节奏对比"
              : /报告/.test(q)
                ? "全书报告"
                : /交换|zip/i.test(q)
                  ? "项目交换"
                  : "章节卡",
          );
      } else if (!desk.running()) desk.open.set(false);
    }
    if (!palette.visible()) palette.toggle();
    palette.fromHome.set(fromHome);
    palette.detail.set(title);
    return;
  }
  close();
}

export function chooseSearchResult(app: ApplicationState, i: number) {
  const m = app.palette;
  const row = m.results()[i];
  if (!row) return;
  if (row.id) {
    const index = app.session
      .data()
      .books.findIndex((b) => b.localBookId === row.id);
    if (index < 0 || (index !== app.session.data().index && !app.session.canChangeBook())) return;
    if (
      app.layout === "desktop" &&
      !app.navigation.shelf() &&
      app.session.data().index === index
    ) {
      m.toggleSearch();
      return;
    }
    app.navigation.typesetting.set(null);
    if (app.layout === "desktop") {
      app.desk.focus.set(false);
      app.paper.open(index);
    } else app.manuscript.selectBook(index);
    m.toggle();
  } else if (row.feature) {
    if (app.layout === "desktop" && searchFeatures.has(row.feature)) {
      const nav = app.navigation;
      if (
        nav.shelf() &&
        ((m.fromHome() && m.detail()) || nav.homePage() || "首页") ===
          row.feature
      ) {
        m.toggleSearch();
        return;
      }
      if (!nav.shelf()) {
        app.desk.focus.set(false);
        nav.typesetting.set(null);
        nav.leave();
      }
      if (m.stacked()) m.commitSearch();
      launch(app, row.feature, true);
      return;
    }
    if (m.stacked()) m.commitSearch();
    launch(app, row.feature);
  }
}

export function bindShortcuts(app: ApplicationState) {
  const nav = app.navigation;
  const blocked = () =>
    !!app.closing.warning() ||
    app.miaobi.historyOpen() ||
    !!app.miaobi.removal() ||
    app.wordLibrary.visible() ||
    nav.settingsOpen() ||
    app.remote.pending() ||
    app.imageModels.visible() ||
    app.artist.visible() ||
    app.naming.visible();
  const { ready } = app.session;
  const openDraft = () =>
    !blocked() && app.closing.flush() && app.cards.shortcut(false);
  function continueWriting() {
    if (blocked() || !app.closing.flush()) return;
    if (app.copilot.focused() && !app.find.visible()) {
      void app.continuation.trigger();
    } else app.cards.shortcut(false);
  }
  cleanup(
    keymap.bind(
      app.challenge.bindings({
        "mod+/": continueWriting,
        "alt+/": continueWriting,
        "mod+shift+/": openDraft,
        "mod+k": () => {
          if (!blocked() && app.closing.flush()) app.palette.toggleSearch();
        },
        "mod+shift+l": () =>
          !blocked() &&
          app.copilot.focused() &&
          !nav.shelf() &&
          !nav.panel() &&
          !nav.richVisible() &&
          app.closing.flush() &&
          app.wordLibrary.open(),
        "mod+s": () => {
          if (!blocked()) app.manuscript.save();
        },
        "mod+f": () => {
          if (blocked() || nav.shelf() || !ready() || !app.closing.flush())
            return;
          if (!app.palette.visible()) app.find.open(true);
        },
      }),
      { when: "always", overFocused: true },
    ),
  );
}
