import { cleanup, effect, signal, windowSize, computed } from "nsh";
import type { ApplicationState } from "../state/application";
import type { WorkflowTask } from "../core/workflowTask";
import { themes } from "../core/skin";
import { dark } from "../ui/Action";
import { createWorkflowDraft } from "./WorkflowDraft";

export const toolIcons = {
  任务: "contents",
  大纲: "diagram",
  规则: "sliders",
  重写: "sync",
  角色: "users",
  词库: "openBook",
  世界: "mountainSun",
  作品: "books",
} as const;
export type Tool = keyof typeof toolIcons;
export const muted = "text-xs leading-5 text-[#72685b] dark:text-[#c5bcb0]";
export const ink = "text-[13px] leading-5 text-[#312920] dark:text-[#efe8db]";
export const heading =
  "text-[13px] font-bold text-[#312920] dark:text-[#efe8db]";
export const group = "p-4 gap-2.5 border-b border-[#97897333]";
export const input =
  "p-2 rounded-md text-[13px] border border-[#99836466] bg-[#fffeFA] dark:bg-[#201f1c] dark:text-[#f7f1e7]";
export function statusLabel(t: WorkflowTask | undefined, remaining: number) {
  if (t?.single && t.status === "succeeded") return "本章重写完成";
  switch (t?.status) {
    case "running":
    case "queued":
      return "正在生成";
    case "review_required":
      return "等待确认";
    case "paused":
      return "已暂停";
    case "interrupted":
    case "failed":
      return "生成中断";
    case "canceled":
      return "已停止";
    case "succeeded":
      return remaining ? "等待继续" : "全书已完成";
    default:
      return "等待开始";
  }
}

export function createWorkflowRail(
  app: ApplicationState,
  rail: () => boolean,
  editorWidth: () => number,
) {
  const nav = app.navigation,
    { b } = app.session,
    w = app.workflow;
  type Book = ReturnType<typeof b>;
  const owner = signal<Book | null>(null),
    tab = signal<Tool>("任务");
  const width = signal(384);
  // A finished or imported workflow book can still request one chapter rewrite.
  const eligible = computed(() => !nav.shelf() && !!b().prosePlan);
  const ordinary = signal(false);
  const mode = () => eligible() && !ordinary() && owner() === b();
  cleanup(w.bindMode(mode));
  const visible = () =>
    mode() &&
    w.open() &&
    !nav.section() &&
    !nav.panel() &&
    !nav.richVisible() &&
    !app.desk.focus();
  const docked = () => visible() && rail() && nav.wide();
  const maxWidth = () =>
    Math.min(
      640,
      Math.floor(windowSize().width * 0.46) - 48,
      editorWidth() - 48 - 360,
    );
  const limit = (n: number) =>
    Math.max(320, Math.min(maxWidth(), Math.round(n)));
  const dockWidth = () => (docked() ? limit(width()) : 0);
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const accent = () => (theme() === themes.dark ? "#ffbda8" : theme().accent);
  const remaining = computed(() => (eligible() ? w.remaining() : 0));
  const status = () =>
    !w.task() && !remaining()
      ? "暂无待生成章节"
      : statusLabel(w.task(), remaining());
  const running = () =>
    w.task()?.status === "running" || w.task()?.status === "queued";
  const failed = () =>
    w.task()?.status === "interrupted" || w.task()?.status === "failed";
  const reviewing = () => w.task()?.status === "review_required";
  const target = computed(() => {
    const id = w.task()?.currentChapterId;
    return id ? b().chapters.findIndex((c) => c.workflowId === id) : -1;
  });
  const blocked = () =>
    app.closing.composing() || app.session.failed() || !app.session.ready();
  const flush = () => mode() && !blocked() && app.closing.flush();
  // Keep short-lived form state across tab switches and drawer resizes. Never
  // carry a review instruction to a different chapter or an incoming task.
  const feedbackText = signal(""),
    includeRule = signal(false),
    showFeedback = signal(false),
    collapsed = signal(false),
    ignored = signal<number[]>([]);
  const draft = createWorkflowDraft(app, flush);
  const rewriteMode = signal<"rewrite" | "plot">("rewrite");
  const rewriteText = signal(""),
    rewriteRule = signal(false);
  const chapter = computed(() => app.session.c());
  effect(() => {
    chapter();
    rewriteText.set("");
    rewriteRule.set(false);
    rewriteMode.set("rewrite");
  });
  function resetFeedback() {
    feedbackText.set("");
    includeRule.set(false);
    showFeedback.set(false);
    collapsed.set(false);
    ignored.set([]);
  }
  function reset() {
    owner.set(null);
    ordinary.set(false);
    tab.set("任务");
    resetFeedback();
    draft.clear();
    rewriteText.set("");
    rewriteRule.set(false);
    rewriteMode.set("rewrite");
  }
  let wasOpen = false;
  effect(() => {
    // A history row may select a different book and immediately request its
    // task. Retain that new request, never the departing book's open drawer.
    const changed = owner() && owner() !== b();
    if (!eligible() || changed) {
      if (owner()) reset();
      if (!eligible() || wasOpen) w.open.set(false);
    }
    wasOpen = w.open();
    if (!eligible()) {
      return;
    }
    if (w.open()) {
      if (!owner()) {
        owner.set(b());
        draft.clear();
      }
      ordinary.set(false);
    }
  });
  const reviewKey = computed(() => {
    const t = w.task();
    return t
      ? [
          t.id,
          t.currentChapterId,
          t.status,
          t.plot?.summary,
          t.review?.summary,
          t.suggestions?.summary,
        ].join("\n")
      : "";
  });
  effect(() => {
    reviewKey();
    resetFeedback();
  });
  function close() {
    if (!app.closing.composing()) w.open.set(false);
  }
  function expand(name: Tool = "任务") {
    if (!eligible() || !app.closing.flush()) return;
    nav.typesetting.set(null);
    nav.enter();
    tab.set(name);
    if (name === "大纲" && width() < 400) width.set(400);
    w.open.set(true);
  }
  function edit() {
    if (!app.closing.flush()) return;
    // Retain a rule draft while the user checks the ordinary editor.
    close();
    ordinary.set(true);
  }
  function select(index: number) {
    if (!flush() || !b().chapters[index]) return;
    app.manuscript.selectChapter(index);
    close();
  }
  return {
    app,
    w,
    tab,
    theme,
    accent,
    status,
    remaining,
    running,
    failed,
    reviewing,
    target,
    blocked,
    flush,
    eligible,
    mode,
    visible,
    docked,
    dockWidth,
    expand,
    close,
    edit,
    select,
    resize: (n: number) => width.set(limit(n)),
    draft,
    dirty: draft.dirty,
    feedbackText,
    includeRule,
    showFeedback,
    collapsed,
    ignored,
    rewriteMode,
    rewriteText,
    rewriteRule,
  };
}
export type WorkflowRailState = ReturnType<typeof createWorkflowRail>;
export type FlowProps = { flow: WorkflowRailState };
