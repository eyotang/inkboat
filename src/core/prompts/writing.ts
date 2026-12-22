import type { Task } from "../writing.ts";
import type { PromptEdits } from "./catalog.ts";
import { promptOverride, resolvePrompt } from "./resolve.ts";

export type RewriteAction =
  | { action: "deai" }
  | { action: "voice"; name: string; voice: string }
  | { action: "custom"; instruction: string };

export function selectionPrompt(
  edits: PromptEdits,
  task: Task,
  rewrite?: RewriteAction,
  inline = false,
) {
  const action =
    rewrite?.action ??
    (task === "润色"
      ? "polish"
      : task === "扩写"
        ? "expand"
        : task === "纠错"
          ? "fix"
          : "");
  if (!action) return;
  const scene = "editor-selection";
  const system = resolvePrompt(edits, scene, "system");
  const values: Record<string, string> = {};
  if (rewrite?.action === "voice") {
    values.人物 = rewrite.name.trim();
    values.口吻 =
      rewrite.voice.trim() ||
      "（作者尚未填写语言指纹，请根据上下文里这个人物已有的说话方式推断）";
  } else if (rewrite?.action === "custom") {
    values.指令 = rewrite.instruction.trim();
  }
  const instruction = resolvePrompt(edits, scene, action, values);
  // Existing unmodified actions keep their original transport and model
  // sampling. The three dedicated rewrite actions use the upstream templates.
  if (!inline && !rewrite && !system.custom && !instruction.custom) return;
  return {
    system: instruction.text + "\n\n" + system.text,
    temperature: instruction.temperature,
    workflowScene:
      action === "voice"
        ? "按人物口吻"
        : action === "deai"
          ? "去AI味"
          : action === "custom"
            ? "自定义改写"
            : task,
  };
}

export function completionPrompt(
  edits: PromptEdits,
  text: string,
  manual = false,
) {
  const scene = "editor-autocomplete";
  const key =
    manual || /[。！？!?；;]$/.test(text.trim()) ? "nextBeat" : "inline";
  const mode = resolvePrompt(edits, scene, key);
  const system = resolvePrompt(edits, scene, "system");
  if (!mode.custom && !system.custom) return;
  return {
    input: "【前文】\n" + text + "\n从前文的断点处直接继续。",
    options: {
      workflowScene: "行内续写",
      temperature: mode.temperature,
      system: system.text + "\n" + mode.text,
    },
  };
}

export type SectionIntent = "title" | "summary" | "outline" | "expand";

export function sectionPrompt(
  edits: PromptEdits,
  chapter: boolean,
  intent: SectionIntent,
) {
  const key =
    intent === "title"
      ? chapter
        ? "chapterName"
        : "volumeName"
      : intent === "outline"
        ? "chapterSummary"
        : intent === "expand"
          ? "chapterOutline"
          : chapter
            ? undefined
            : "volumeSummaryPolish";
  const system = resolvePrompt(edits, "free-instruction", "system");
  const task = key ? resolvePrompt(edits, "free-instruction", key) : undefined;
  if (intent === "expand" || task?.custom || system.custom)
    return { system: system.text, instruction: task?.text };
}

// The generic tools receive only the visible draft. The dedicated forms can
// additionally format their own reviewed fields.
export function toolPrompt(edits: PromptEdits, task: Task, draft: string) {
  if (task === "取名") {
    const custom = promptOverride(edits, "naming", "system");
    if (custom)
      return {
        input: draft,
        options: {
          system: custom.text,
          temperature: custom.temperature,
          workflowScene: "取名",
        },
      };
  }
  if (task === "简介") {
    const system = resolvePrompt(edits, "book-intro", "system");
    const generate = resolvePrompt(edits, "book-intro", "generateTask");
    if (system.custom || generate.custom)
      return {
        input: "【作品信息】\n" + draft + "\n【任务】" + generate.text,
        options: {
          system: system.text,
          temperature: generate.temperature,
          workflowScene: "作品简介",
        },
      };
  }
}

// Keep only the two paragraphs closest to the caret. A long current
// paragraph already supplies the entire local scene.
export function editorPrompt(
  edits: PromptEdits,
  before: string,
  chapter: { title: string; prosePlan?: { summary?: string } },
  manual: boolean,
  characters = "",
) {
  const context = before.slice(manual ? -400 : -260).trim();
  if (!context) return;
  const lines = context
    .split(/[\r\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const focus =
    lines.at(-1)!.length >= 80 ? lines.at(-1)! : lines.slice(-2).join(" ");
  const last = (text: string, count: number, length: number) =>
    text
      .split(/(?<=[。！？!?；;])/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(-count)
      .join(" ")
      .slice(-length)
      .replace(/^[\uDC00-\uDFFF]/, "");
  const prefix = last(focus, 3, 220);
  const next = manual || /[。！？!?；;]$/.test(context);
  const mode = resolvePrompt(
    edits,
    "editor-autocomplete",
    next ? "nextBeat" : "inline",
  );
  const system = resolvePrompt(edits, "editor-autocomplete", "system");
  return {
    input: [
      characters,
      chapter.title && "【本章】" + chapter.title,
      chapter.prosePlan?.summary && "【本章目标】" + chapter.prosePlan.summary,
      "【场景锚点】" + last(prefix, 2, 160),
      "【前文】\n" + prefix,
      "从前文的断点处直接继续。",
    ]
      .filter(Boolean)
      .join("\n"),
    options: {
      workflowScene: manual ? "快捷续写" : "打字补全",
      system: system.text + "\n" + mode.text,
      temperature: mode.temperature,
    },
  };
}
