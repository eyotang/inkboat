import {sceneModels} from "./sceneModels";
import { signal } from "nsh";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";
import type { createAssistant } from "./assistant";
export function createModels(
  disk: Desktop,
  read: Services["models"],
  assistant: ReturnType<typeof createAssistant>,
) {
  const key = "model.local.remembered";
  const rows = signal<string[]>([]),
    message = signal(""),
    busy = signal(false);
  const valid = (v: string) => !!v.trim() && !/cloud|[\r\n]/i.test(v);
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
    const name = assistant.model().trim();
    if (!forget && !valid(name)) {
      message.set("请先选择本机模型");
      return;
    }
    busy.set(true);
    try {
      if (forget) await disk.storage.removeItem(key);
      else await disk.storage.setItem(key, name);
      if ((await disk.storage.getItem(key)) !== (forget ? null : name))
        throw Error();
      message.set(forget ? "已清除默认模型" : "已在此设备记住模型名");
    } catch {
      message.set("设备设置未保存");
    } finally {
      busy.set(false);
    }
  }
  void disk.storage
    .getItem(key)
    .then((name) => {
      if (name && valid(name) && !assistant.model()) assistant.model.set(name);
    })
    .catch(() => message.set("无法读取默认模型"));
  return { scenes:sceneModels(disk,assistant.model,valid),rows, refresh, remember, message };
}
