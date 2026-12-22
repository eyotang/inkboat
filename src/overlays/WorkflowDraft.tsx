import { signal } from "nsh";
import type { ApplicationState } from "../state/application";
import { profileDefaults } from "../core/bookProfile";
import { canonicalModel, validModel } from "../core/modelProfiles";

const ruleFields = [
  "writingRules",
  "writingStyle",
  "narrativeStyle",
  "perspective",
] as const;
const workFields = [
  "platform",
  "category",
  "coreSetting",
  "storyLine",
  "model",
] as const;
export type WorkflowField =
  | (typeof ruleFields)[number]
  | (typeof workFields)[number];
export type WorkflowForm = "规则" | "作品";
type Pending = Partial<Record<WorkflowField, { base: string; value: string }>>;
const columns = (form: WorkflowForm): readonly WorkflowField[] =>
  form === "规则" ? ruleFields : workFields;
function readBlock(settings: string, label: string) {
  const records = settings.split(/^【([^】\n]+)】[ \t]*\r?\n/gm);
  for (let i = 1; i < records.length; i += 2)
    if (records[i] === label) return records[i + 1].trim();
  return "";
}

// Only keep fields the author changed. Chapter checkpoints can update the book
// many times while a form is open, including adding accepted review feedback.
export function createWorkflowDraft(
  app: ApplicationState,
  flush: () => boolean,
) {
  const { b, edit } = app.session;
  const pending = signal<Pending>({});
  const confirming = signal(false);
  const message = signal<{ form: WorkflowForm; text: string } | null>(null);
  function stored(key: WorkflowField): string {
    const book = b(),
      plan = book.prosePlan;
    if (key === "model") return book.workflowModel ?? "";
    if (key === "platform" || key === "category")
      return book.profile?.[key] ?? "";
    if (key === "coreSetting" || key === "storyLine")
      return (
        plan?.[key] ??
        readBlock(
          plan?.settings ?? "",
          key === "coreSetting" ? "核心设定" : "故事线",
        )
      );
    return plan?.[key] ?? "";
  }
  const value = (key: WorkflowField) => pending()[key]?.value ?? stored(key);
  function change(key: WorkflowField, next: string) {
    const updates = { ...pending() };
    const base = updates[key]?.base ?? stored(key);
    if (next === base) delete updates[key];
    else updates[key] = { base, value: next };
    pending.set(updates);
    confirming.set(false);
    message.set(null);
  }
  const changes = (form: WorkflowForm) =>
    columns(form).filter((key) => !!pending()[key]);
  const count = (form: WorkflowForm) => changes(form).length;
  const dirty = () => Object.keys(pending()).length > 0;
  function clear(form?: WorkflowForm) {
    const next = { ...pending() };
    if (form) for (const key of columns(form)) delete next[key];
    pending.set(form ? next : {});
    confirming.set(false);
    message.set(null);
  }
  function limit(key: WorkflowField) {
    const standard =
      key === "writingRules" ? 1000 : key === "writingStyle" ? 1500 : 2000;
    return Math.max(
      standard,
      pending()[key]?.base.length ?? stored(key).length,
    );
  }
  function save(form: WorkflowForm, confirmed = false) {
    if (!flush() || !b().prosePlan) return;
    const keys = changes(form);
    if (!keys.length) return;
    const error = (text: string) => {
      confirming.set(false);
      message.set({ form, text });
    };
    for (const key of keys) {
      const row = pending()[key]!;
      if (row.base !== stored(key) && row.value.trim() !== stored(key))
        return error("原设置已有变化，请放弃修改后重新核对。");
      if (row.value.includes("\0") || row.value.length > limit(key))
        return error("请核对字段内容和长度。");
    }
    const model = value("model").trim();
    if (keys.includes("model")) {
      if (
        model &&
        (!validModel(model) ||
          !app.models.profiles.enabled(canonicalModel(model)))
      )
        return error("请先选择可用的正文模型。");
      if (!confirmed && b().chapters.some((c) => !!c.body.trim())) {
        confirming.set(true);
        return;
      }
    }
    if (keys.some((key) => key !== "model")) {
      edit(() => {
        const book = b();
        for (const key of keys) {
          if (key === "model") continue;
          const text = value(key).trim();
          if (key === "platform" || key === "category") {
            book.profile ??= {
              ...profileDefaults(),
              platform: "",
              perspective: book.prosePlan!.perspective,
              tags: [],
              created: Date.now(),
            };
            book.profile[key] = text;
            book.profile.updated = Date.now();
          } else book.prosePlan![key] = text;
        }
      });
    }
    if (keys.includes("model")) app.workflow.setModel(model);
    clear(form);
    message.set({ form, text: "已保存，自下一章生效。" });
  }
  return {
    value,
    change,
    count,
    dirty,
    clear,
    limit,
    save,
    confirming,
    notice: (form: WorkflowForm) =>
      message()?.form === form ? message()!.text : "",
  };
}
