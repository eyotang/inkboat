import type { PromptEdits } from "./catalog.ts";
import { selectionPrompt, type RewriteAction } from "./writing.ts";

export type InlineAction = "润色" | "扩写" | "纠错" | RewriteAction;

// Keep surrounding context exclusive to the in-editor command. Draft tools
// still send only the manually supplied text. Don't split a UTF-16 pair at
// either end of the context window.
export function inlinePrompt(
  edits: PromptEdits,
  action: InlineAction,
  range: {
    chapter: { title: string; prosePlan?: { summary: string } };
    body: string;
    start: number;
    end: number;
  },
) {
  const task = typeof action === "string" ? action : "自定义";
  const options = selectionPrompt(
    edits,
    task,
    typeof action === "string" ? undefined : action,
    true,
  )!;
  const { body, start, end, chapter } = range;
  const title = chapter.title,
    summary = chapter.prosePlan?.summary;
  const before = body
    .slice(Math.max(0, start - 220), start)
    .replace(/^[\uDC00-\uDFFF]/, "")
    .trim();
  const after = body
    .slice(end, end + 220)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
  const context = [
    title && "【当前章节】\n" + title,
    summary && "【章节摘要】\n" + summary,
    before && "【选区前文】\n" + before,
    after && "【选区后文】\n" + after,
  ]
    .filter(Boolean)
    .join("\n\n");
  const input = [
    title && "【本章】" + title,
    summary && "【本章目标】" + summary,
    context && "【上下文】\n" + context,
    "【选中文本】\n" + body.slice(start, end),
  ]
    .filter(Boolean)
    .join("\n");
  return { task, options, input } as const;
}
