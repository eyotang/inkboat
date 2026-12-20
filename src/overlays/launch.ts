import type { ApplicationState } from "../state/application";
import type { Feature } from "../core/palette";

export function launch(
  app: ApplicationState,
  title: Feature,
  fromHome = false,
) {
  const nav = app.navigation,
    palette = app.palette;
  if (!app.session.ready()) return;
  const close = () => {
    if (palette.visible()) palette.toggle();
  };
  if (title === "首页") {
    app.desk.focus.set(false);
    nav.leave();
    if (app.catalog.open()) app.catalog.toggle();
  } else if (title === "提示词管理" && (fromHome || palette.text().includes("场景"))) {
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
  } else if (
    title === "模型管理" ||
    title === "工作流建书" ||
    title === "封面制作" ||
    title === "设置" ||
    title === "听书" ||
    title === "备份与恢复" ||
    title === "工作流历史"
  ) {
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
