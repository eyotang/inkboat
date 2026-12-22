import type { ApplicationState } from "./application";
import { launch } from "./commands";
export function bindSelection(
  app: ApplicationState,
  mode: "故事线" | "时间线" | "新建",
) {
  const range = app.assistant.selection.current();
  if (!range || !app.closing.flush() || !app.session.ready()) return;
  const stories = app.relations.stories;
  const alreadyOpen = app.writingPanels.active() === mode;
  const newNode = mode === "新建" || (alreadyOpen && mode === "故事线");
  if (newNode && stories.editing()) return "请先完成正在编辑的节点";
  if (alreadyOpen && mode === "时间线" && app.timeline.draft())
    return "请先完成正在编辑的时间节点";
  const tool = mode === "时间线" ? "时间线" : "故事线";
  app.writingPanels.showBinding(tool);
  if (app.writingPanels.active() !== tool) return;
  if (
    alreadyOpen &&
    mode === "时间线" &&
    app.timeline.selected() &&
    app.timeline.selected() === app.timeline.active()
  ) {
    app.timeline.bind();
  }
  if (newNode && stories.active()) {
    stories.start("node");
    if (stories.node()) {
      stories.update({
        title: Array.from(range.body.slice(range.start, range.end).trim())
          .slice(0, 22)
          .join(""),
      });
      stories.bind(range, "");
    }
  }
  return true;
}
export function quoteInAgent(app: ApplicationState) {
  const range = app.assistant.selection.current();
  const text = range?.body.slice(range.start, range.end).trim();
  if (!range || !text) return "请先选中一段正文";
  if (text.length > 20000) return "选中的文字过长，请分段引用";
  return agentDraft(
    app,
    "@" +
      (range.chapter.title || "当前章节") +
      "\n\n以下是我选中的正文片段：\n\n" +
      text,
    "chapter",
  );
}
export function agentDraft(
  app: ApplicationState,
  prompt: string,
  reference: "chapter" | "breakdown",
) {
  const studio = app.studio;
  if (
    studio.busy() ||
    studio.preview() ||
    studio.agent.preview() ||
    studio.question() ||
    studio.context.file() ||
    studio.context.selected().length ||
    studio.context.resources().length ||
    studio.context.skills.active() ||
    studio.breakdown.running()
  )
    return "请先处理 Agent 中的草稿或任务";
  if (!app.closing.flush()) return "请先保存当前修改";
  const prior = studio.threadId();
  studio.newThread();
  if (studio.threadId() === prior && studio.history().length)
    return "当前无法新建对话";
  const mentions = studio.context.mentions,
    owner = app.session.b();
  mentions.add(
    reference === "chapter"
      ? mentions.chapter(app.session.c(), owner.index)
      : mentions.project(owner),
  );
  studio.question.set(prompt);
  app.navigation.leave();
  launch(app, "Agent 写作", true);
}
