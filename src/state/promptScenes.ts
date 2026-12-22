import { signal, computed } from "nsh";
import type { ApplicationState } from "./application";
import {
  checkEdit,
  renderPrompt,
  scenes,
  slotKey,
  type PromptEdit,
} from "../core/prompts/catalog";
import {
  original,
  sameValue,
  setPrompt,
  updated,
} from "../core/prompts/markdown";
import type { PromptFileDef, PromptSlotDef } from "../core/prompts/types";

type Selection = { file: PromptFileDef; part: PromptSlotDef };
export function createPromptScenes(app: ApplicationState) {
  const { data, edit, failed, ready } = app.session;
  const group = signal<PromptFileDef | null>(null);
  const query = signal(""),
    modifiedOnly = signal(false);
  const selected = signal<Selection | null>(null);
  const text = signal(""),
    temperature = signal(""),
    compare = signal(false);
  const values = signal<Record<string, string>>({});
  const message = signal(""),
    status = signal("");
  const confirm = signal<"reset" | "replace" | "close" | "scene" | "">("");
  const writable = () => ready() && !failed();
  const override = (file: PromptFileDef, part: PromptSlotDef) =>
    data().promptEdits[slotKey(file.id, part.key)];
  const valueOf = (file: PromptFileDef, part: PromptSlotDef) =>
    override(file, part) ?? original(part);
  const modified = (file: PromptFileDef) =>
    file.slots.some((part) => !!override(file, part));
  const outdated = (file: PromptFileDef, part: PromptSlotDef) =>
    updated(part, override(file, part));
  const groups = computed(() => {
    const q = query().trim().toLowerCase();
    const includes = (s: string) => s.toLowerCase().includes(q);
    const filtered = scenes.filter(
      (file) =>
        (!modifiedOnly() || modified(file)) &&
        (!q ||
          [file.name, file.id, file.description, file.group].some(includes) ||
          file.slots.some(
            (part) =>
              includes(part.label) || includes(valueOf(file, part).text),
          )),
    );
    return [...new Set(filtered.map((file) => file.group))].map((title) => ({
      title,
      files: filtered.filter((file) => file.group === title),
    }));
  });
  function clear() {
    message.set("");
    confirm.set("");
  }
  function toggle(file: PromptFileDef | null) {
    clear();
    status.set("");
    group.set(file === group() ? null : file);
  }
  function search(q: string) {
    query.set(q);
    toggle(null);
  }
  function load(value: PromptEdit) {
    clear();
    text.set(value.text);
    temperature.set(String(value.temperature ?? ""));
  }
  function open(file: PromptFileDef, part: PromptSlotDef, comparing = false) {
    status.set("");
    values.set({});
    compare.set(comparing);
    load(valueOf(file, part));
    selected.set({ file, part });
  }
  function draft(part: PromptSlotDef): PromptEdit {
    return {
      text: text(),
      temperature:
        part.defaultTemperature === undefined
          ? undefined
          : temperature().trim()
            ? Number(temperature())
            : NaN,
    };
  }
  function dirty() {
    const item = selected();
    return (
      !!item && !sameValue(draft(item.part), valueOf(item.file, item.part))
    );
  }
  function close() {
    if (dirty() && confirm() !== "close") {
      confirm.set("close");
      message.set("还有未保存的修改，确定放弃吗？");
      return;
    }
    selected.set(null);
    clear();
  }
  function resetScene(file: PromptFileDef) {
    if (!writable() || group() !== file) return;
    if (confirm() !== "scene") {
      confirm.set("scene");
      return;
    }
    edit(() => {
      for (const part of file.slots)
        delete data().promptEdits[slotKey(file.id, part.key)];
    });
    clear();
    app.session.writePrompt(file);
    status.set(file.name + " · 已恢复默认");
  }
  function updateTemp(file: PromptFileDef, part: PromptSlotDef, next: number) {
    if (
      !writable() ||
      part.defaultTemperature === undefined ||
      !Number.isFinite(next)
    )
      return;
    const saved = valueOf(file, part);
    const value = { ...saved, temperature: Math.round(next * 100) / 100 };
    if (checkEdit(part, value) || sameValue(value, saved)) return;
    edit(() => setPrompt(data().promptEdits, file, part, value));
    app.session.writePrompt(file);
    clear();
    status.set(part.label + " · 温度已更新");
  }
  function save(reset = false) {
    const item = selected();
    if (!item || !writable()) return;
    const { file, part } = item;
    const value = reset ? original(part) : draft(part);
    const error = checkEdit(part, value);
    if (error) {
      message.set(error);
      return;
    }
    edit(() => setPrompt(data().promptEdits, file, part, value));
    app.session.writePrompt(file);
    load(value);
    message.set(reset ? "已恢复内置提示词" : "本段已更新");
    return true;
  }
  function reset() {
    if (confirm() === "reset") save(true);
    else {
      confirm.set("reset");
      message.set("本段提示词与温度将恢复为内置默认值");
    }
  }
  let replaced = "";
  function apply() {
    const item = selected();
    if (!item || !ready()) return;
    const part = item.part;
    const error = checkEdit(part, draft(part));
    if (error) {
      message.set(error);
      return;
    }
    for (const name of part.variables ?? [])
      if (!values()[name]?.trim()) {
        message.set("请填写" + name);
        return;
      }
    const idea = app.assistant.idea();
    if (idea && (confirm() !== "replace" || replaced !== idea)) {
      replaced = idea;
      confirm.set("replace");
      message.set("当前作品已有模型草稿，再次确认将替换该草稿。");
      return;
    }
    const rendered = renderPrompt(text(), values());
    const temp = draft(part).temperature;
    selected.set(null);
    app.palette.toggle();
    app.cards.compose(rendered, false, temp);
  }
  function cards(global: boolean, add = false) {
    app.palette.toggle();
    app.cards.show("提示词");
    app.cards.global.set(global);
    if (add) app.cards.add();
  }
  function accept() {
    const file = app.promptFiles.accept();
    if (!file) return;
    search("");
    modifiedOnly.set(false);
    group.set(file);
  }
  return {
    app,
    group,
    query,
    modifiedOnly,
    groups,
    selected,
    text,
    temperature,
    compare,
    values,
    message,
    status,
    confirm,
    writable,
    override,
    valueOf,
    modified,
    outdated,
    clear,
    toggle,
    search,
    open,
    load,
    dirty,
    close,
    resetScene,
    updateTemp,
    save,
    reset,
    apply,
    cards,
    accept,
  };
}
export type PromptScenesModel = ReturnType<typeof createPromptScenes>;
