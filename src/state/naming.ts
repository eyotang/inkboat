import { cleanup, computed, effect, signal } from "nsh";
import {
  categories,
  nameConfig,
  nameRequest,
  namingPrompt,
  namingScene,
  namingSystem,
  parseNames,
  randomSurname,
  type NameCategory,
  type NameConfig,
} from "../core/naming";
import { canonicalModel, validModel } from "../core/modelProfiles";
import { DeclinedRequest, isRemote } from "../core/providers";
import { checkEdit, type PromptEdit } from "../core/prompts/catalog";
import { original, sameValue, setPrompt } from "../core/prompts/markdown";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { createManuscript } from "./manuscript";
import type { createClosing } from "./closing";
import type { createModels } from "./models";
import type { Services } from "./ports";

export function createNaming(
  session: Session,
  nav: Navigation,
  closing: ReturnType<typeof createClosing>,
  manuscript: ReturnType<typeof createManuscript>,
  models: ReturnType<typeof createModels>,
  run: Services["runLocal"],
  preferred: () => string = models.remembered,
) {
  const { b, ready, data, access } = session;
  const owner = signal<ReturnType<typeof b> | null>(null),
    visible = signal(false),
    category = signal<NameCategory>("person"),
    configs = signal<Partial<Record<NameCategory, NameConfig>>>({}),
    candidates = signal<Partial<Record<NameCategory, string[]>>>({}),
    message = signal(""),
    loading = signal<NameCategory | null>(null),
    settings = signal(false),
    composing = signal(false),
    selectedModel = signal("");
  const config = (id = category()) => configs()[id] ?? nameConfig(id);
  const results = () => candidates()[category()] ?? [];
  const spec = () => categories[category()];
  const prompt = () => namingPrompt(data().promptEdits);
  const options = computed(() =>
    Array.from(
      new Set([
        preferred(),
        models.remembered(),
        ...models.profiles.options().map((p) => p.code),
        ...models.rows(),
      ]),
    ).filter((code) => validModel(code) && models.profiles.enabled(code)),
  );
  const model = () => selectedModel() || preferred() || options()[0] || "";
  const ordinary = () =>
    ready() &&
    !nav.shelf() &&
    !nav.panel() &&
    !nav.richVisible() &&
    !access.actionLocked();
  const current = () => owner() === b() && ordinary();
  const active = () => visible() && current() && !closing.composing();
  const busy = () => !!loading();
  let controller: AbortController | undefined;
  function compose(value: boolean) {
    composing.set(value);
    closing.composing.set(value);
  }
  function open() {
    if (!ordinary() || !closing.flush()) return;
    owner.set(b());
    visible.set(true);
  }
  function close() {
    if (closing.composing()) return;
    visible.set(false);
    settings.set(false);
    message.set("");
  }
  function clear() {
    controller?.abort();
    controller = undefined;
    loading.set(null);
    if (composing()) compose(false);
    visible.set(false);
    settings.set(false);
    owner.set(null);
    selectedModel.set("");
    category.set("person");
    candidates.set({});
    configs.set({});
    message.set("");
  }
  // Hiding the floating window preserves the form and pending results. Leaving
  // this editor, changing books or starting a locked task ends the session.
  effect(() => {
    if (owner() && !current()) clear();
  });
  cleanup(clear);

  function select(id: NameCategory) {
    if (!active()) return;
    category.set(id);
    message.set("");
  }
  function change(next: Partial<NameConfig>) {
    const id = category();
    configs.set({ ...configs(), [id]: { ...config(id), ...next } });
    message.set("");
  }
  function random(type: "单姓" | "复姓") {
    if (active() && category() === "person")
      change({ fixed: randomSurname(type) });
  }

  const draftModel = signal(""),
    system = signal(""),
    temperature = signal("");
  let before: PromptEdit | undefined;
  function loadPrompt(value: PromptEdit) {
    system.set(value.text);
    temperature.set(String(value.temperature));
    message.set("");
  }
  function configure() {
    if (!active() || busy()) return;
    before = prompt();
    loadPrompt(before);
    draftModel.set(selectedModel());
    settings.set(true);
  }
  function dismiss() {
    if (!active()) return;
    message.set("");
    settings.set(false);
  }
  function save() {
    if (!active() || !settings() || busy() || !before) return;
    if (!sameValue(before, prompt())) {
      message.set("提示词已在别处改动，请返回并重新打开设置");
      return;
    }
    const code = canonicalModel(draftModel());
    if (
      draftModel().trim() &&
      (!validModel(code) || !models.profiles.enabled(code))
    ) {
      message.set("模型代码无效或已禁用");
      return;
    }
    const value = {
      text: system().trim(),
      temperature: temperature().trim() ? Number(temperature()) : NaN,
    };
    const error = checkEdit(namingSystem, value);
    if (error || session.failed()) {
      message.set(error || "请先解决保存问题");
      return;
    }
    if (!sameValue(before, value)) {
      session.edit(() =>
        setPrompt(data().promptEdits, namingScene, namingSystem, value),
      );
      session.writePrompt(namingScene);
    }
    selectedModel.set(code);
    dismiss();
  }

  async function generate() {
    if (!active() || settings() || busy() || models.profiles.loading()) return;
    const code = canonicalModel(model());
    if (!validModel(code) || !models.profiles.enabled(code)) {
      configure();
      message.set(
        code
          ? "模型已禁用或配置不可用"
          : "还没有可用模型，请选择或输入模型代码",
      );
      return;
    }
    const id = category(),
      request = nameRequest(id, config(id)),
      scene = prompt(),
      task = new AbortController();
    controller = task;
    loading.set(id);
    message.set("");
    const timeout = setTimeout(
      () => {
        if (controller !== task) return;
        controller = undefined;
        task.abort();
        loading.set(null);
        message.set("取名请求超时，请稍后重试");
      },
      (models.profiles.find(code)?.wait ?? 120) * 1000,
    );
    try {
      const options = {
        system: scene.text,
        temperature: scene.temperature,
        recordBook: b(),
        workflowScene: "取名器",
        signal: task.signal,
      };
      const result = await run(code, request, "自定义", options);
      if (controller !== task || !current()) return;
      if (
        request !== nameRequest(id, config(id)) ||
        !sameValue(scene, prompt())
      ) {
        message.set("取名条件或提示词已变化，请重新生成");
        return;
      }
      const names = parseNames(result.output);
      if (!names.length) {
        message.set(
          result.output.trim() ? "未解析到可用的名字" : "AI 暂无返回内容",
        );
        return;
      }
      candidates.set({ ...candidates(), [id]: names });
      message.set(
        "已生成 " + names.length + " 个" + categories[id].label + "名称",
      );
    } catch (error) {
      if (controller === task) {
        message.set(
          error instanceof DeclinedRequest
            ? "已取消云端请求"
            : error instanceof Error && error.message === "模型没有返回结果"
              ? "AI 暂无返回内容"
              : isRemote(code)
                ? "生成失败，请检查云端模型、密钥和返回内容"
                : "生成失败，请检查本机模型、服务和返回内容",
        );
      }
    } finally {
      clearTimeout(timeout);
      if (controller === task) {
        controller = undefined;
        loading.set(null);
      }
    }
  }
  function insert(name: string) {
    if (!active() || !results().includes(name)) return;
    message.set(
      manuscript.insert(name, "ai")
        ? "已插入：" + name
        : "未能插入，请先在正文中定位光标",
    );
  }
  return {
    open,
    visible,
    close,
    category,
    select,
    spec,
    config,
    change,
    random,
    busy,
    loading,
    message,
    results,
    insert,
    generate,
    composing,
    compose,
    options,
    model,
    settings,
    configure,
    dismiss,
    draftModel,
    system,
    temperature,
    restore: () => loadPrompt(original(namingSystem)),
    save,
  };
}
