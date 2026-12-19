import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
export function sceneModels(
  disk: Desktop,
  current: () => string,
  valid: (s: string) => boolean,
) {
  function scene(name: string) {
    const key = "model.local.scene." + name;
    const saved = signal(""),
      message = signal(""),
      busy = signal(true);
    void disk.storage
      .getItem(key)
      .then((value) => {
        if (value && valid(value)) saved.set(value);
        else if (value) message.set("模型配置无效");
      })
      .catch(() => message.set("读取失败"))
      .finally(() => busy.set(false));
    async function save(clear: boolean) {
      if (busy()) return;
      const next = clear ? null : current().trim();
      if (next !== null && !valid(next)) {
        message.set("请先选择本机模型");
        return;
      }
      busy.set(true);
      try {
        if (next === null) await disk.storage.removeItem(key);
        else await disk.storage.setItem(key, next);
        if ((await disk.storage.getItem(key)) !== next) throw Error();
        saved.set(next ?? "");
        message.set(next ? "已记住" : "已清除");
      } catch {
        message.set("设备设置未确认，请重开核对");
      } finally {
        busy.set(false);
      }
    }
    return { saved, message, save, resolve: () => saved() || current() };
  }
  return {
    chat: scene("chat"),
    plan: scene("plan"),
    analysis: scene("analysis"),
  };
}
