import type { createImageModels } from "./imageModels";
import { modelSlots } from "./modelSlots";
import { sceneModels } from "./sceneModels";
import { signal, effect } from "nsh";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";
import type { createAssistant } from "./assistant";
import type { createModelProfiles } from "./modelProfiles";
import { canonicalModel, validModel } from "../core/modelProfiles";
export function createModels(
  disk: Desktop,
  read: Services["models"],
  assistant: ReturnType<typeof createAssistant>,
  profiles: ReturnType<typeof createModelProfiles>,
  images: ReturnType<typeof createImageModels>,
) {
  const rows = signal<string[]>([]),
    message = signal(""),
    busy = signal(false);
  const valid = (v: string) => validModel(v) && profiles.enabled(v);
  // A removed registered profile must not silently turn into a hand-typed
  // local model if a later preference write fails. Keep old manual IDs valid.
  const known = new Set<string>();
  effect(() => {
    for (const row of profiles.options()) known.add(row.code);
  });
  const scenes = sceneModels(
    disk,
    assistant.model,
    validModel,
    profiles.enabled,
    (): string => slots.manual(),
    (code) => !known.has(code) || !!profiles.find(code),
  );
  const slots = modelSlots(disk, scenes, profiles, images, assistant.model);
  const remembered = scenes.text.saved;
  async function refresh(compatible = false) {
    if (!read || busy()) return;
    busy.set(true);
    rows.set([]);
    message.set("正在读取本机模型");
    try {
      const list = await read(compatible);
      rows.set(list);
      message.set(
        list.length ? "选择后请核对本地模型来源" : "没有可用的本地模型",
      );
    } catch {
      message.set("读取失败，请检查本机模型服务");
    } finally {
      busy.set(false);
    }
  }
  async function remember(forget: boolean) {
    if (busy()) return;
    const name = canonicalModel(assistant.model());
    if (!forget && !valid(name)) {
      message.set("请先选择本机模型");
      return;
    }
    busy.set(true);
    try {
      if (!(await slots.set("text_assist", forget ? "" : name))) throw Error();
      message.set(forget ? "已清除默认模型" : "已在此设备记住模型名");
    } catch {
      message.set("设备设置未保存");
    } finally {
      busy.set(false);
    }
  }
  void scenes.text.ready.then(() => {
    if (scenes.text.locked()) message.set("无法读取默认模型");
  });
  return {
    scenes,
    slots,
    rows,
    refresh,
    remember,
    remembered,
    message,
    profiles,
    busy,
  };
}
