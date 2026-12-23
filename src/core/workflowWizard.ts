// The reference implementation's local-workflow-engine builds JSON jobs for the wizard. Keep
// the original NSH plain-text adapters for books without relevant overrides.
import { readJSON } from "./analysis.ts";
import {
  detailInput,
  ideaInput,
  ideaMaterials,
  planMaterials,
  revisionInput,
  settingTabs,
  storySettings,
  volumeInstruction,
  type IdeaAction,
  type Plan,
  type SettingField,
} from "./plans.ts";
import type { PromptEdits } from "./prompts/catalog.ts";
import { resolvePrompt } from "./prompts/resolve.ts";
import { readWorkflowSettings } from "./workflowSettings.ts";

export type WizardRequest = {
  input: string;
  json?: "idea" | "outline" | "setting";
  section?: SettingField;
};
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Check the minimum fields the local adapters actually use before opening
// the confirmation. Extra example fields and wording remain user-editable.
function checkShape(kind: WizardRequest["json"], text: string) {
  let shape: unknown;
  try {
    shape = JSON.parse(text);
  } catch {
    throw Error("请检查提示词中的输出结构，需填写完整的 JSON 对象");
  }
  if (!object(shape)) throw Error("提示词中的输出结构必须是 JSON 对象");
  if (kind === "idea" && typeof shape.ideaText !== "string")
    throw Error("灵感输出结构需要保留 ideaText");
  if (
    kind === "outline" &&
    (!(Array.isArray(shape.titleOptions) || typeof shape.title === "string") ||
      !Array.isArray(shape.volumes))
  )
    throw Error("大纲输出结构需要保留书名和 volumes");
  if (
    kind === "setting" &&
    (!Array.isArray(shape.worldCards) ||
      !object(shape.core) ||
      !Array.isArray(shape.characters) ||
      !Array.isArray(shape.storylines))
  )
    throw Error(
      "设定输出结构需要保留 worldCards、core、characters 和 storylines",
    );
}

export function wizardRequest(
  p: Plan,
  edits: PromptEdits | undefined,
  action?: IdeaAction | "details",
  setting?: SettingField,
  instruction?: string,
): WizardRequest {
  if (action === "details") return { input: detailInput(p) };
  const slot = (key: string) => resolvePrompt(edits, "workflow-wizard", key);
  const kind = action ? "idea" : p.step === 2 ? "outline" : "setting";
  const shape = slot(kind + "Shape");
  const current = kind === "outline" ? p.outline : storySettings(p);
  const section =
    kind === "setting"
      ? (setting ?? (current ? "settings" : undefined))
      : undefined;
  const note = !action ? slot(kind + "AdjustNote") : undefined;
  const fallback = !action ? slot(kind + "AdjustFallback") : undefined;
  // A direct reroll is also the adjustment path without typed instructions
  // when an author has set a default rule for this scope.
  const reroll =
    !instruction?.trim() &&
    !!(section ? p[section] : current)?.trim() &&
    (note?.custom || fallback?.custom);
  const adjust = !action && (!!instruction?.trim() || reroll);
  const task = adjust
    ? undefined
    : slot(
        action
          ? action === "expand" && p.idea.trim()
            ? "inspirationExpand"
            : "inspirationRandom"
          : kind + "Task",
      );
  const body = action ? slot("inspirationBody") : undefined;
  const system = adjust
    ? resolvePrompt(edits, "workflow-writer", "jsonSystem", {
        JSON形状: shape.text,
        补充要求: note!.text,
      })
    : resolvePrompt(edits, "structured-analysis", "system", {
        JSON形状: shape.text,
      });
  const custom =
    shape.custom ||
    system.custom ||
    task?.custom ||
    body?.custom ||
    (adjust && (note?.custom || reroll));
  if (!custom)
    return {
      input: action
        ? ideaInput(p, action)
        : revisionInput(p, setting, instruction),
    };

  if (shape.custom) checkShape(kind, shape.text);
  const input = [
    system.text,
    action ? ideaMaterials(p, action) : planMaterials(p),
    kind === "outline" && adjust && "当前大纲\n" + current,
    kind === "setting" && current && "当前设定\n" + current,
    task && "【任务】" + task.text + (body?.text ?? ""),
    action === "optimize" && "在已有灵感基础上优化，保留作者原意。",
    action && "ideaText 只写灵感正文，限 1000 字符。",
    kind === "outline" && volumeInstruction,
    section &&
      "本次只调整【" +
        settingTabs[section] +
        "】，其他部分保持原样。返回完整设定 JSON，仅采用指定部分。",
    adjust && "调整要求 " + (instruction?.trim() || fallback!.text),
    "只输出一个完整 JSON 对象，不要附加说明或代码围栏。",
  ]
    .filter(Boolean)
    .join("\n");
  return { input, json: kind, section };
}

// Use the exact format shown at confirmation even if preferences change
// while the request is in flight. Never apply another tab's response.
export function wizardOutput(job: WizardRequest, raw: string): string {
  if (!job.json) return raw;
  const text = raw.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i, "");
  const value = readJSON(text);
  if (!object(value)) throw Error("返回结果不是 JSON 对象");
  if (job.json === "idea") {
    if (typeof value.ideaText !== "string" || !value.ideaText.trim())
      throw Error("未返回灵感正文");
    return value.ideaText.trim();
  }
  if (job.json === "setting") {
    const parts = readWorkflowSettings(text);
    if (!parts) throw Error("未返回完整设定");
    if (job.section) {
      const content = parts[job.section];
      if (!content?.trim()) throw Error("未返回所选设定");
      return content;
    }
  }
  // Keep the original JSON text available for the existing editor/parser.
  return text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1").trim();
}
