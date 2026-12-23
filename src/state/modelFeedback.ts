import type { ApplicationState } from "./application";

export const textTestSuccess = "模型已返回有效回复，测试成功";
export const imageTestTimeout = "2 分钟内未收到模型列表，请检查接口配置";
export function imageTestMessage(found: boolean) {
  return found
    ? "模型列表可访问，已找到此模型。尚未验证生图，本次未生成图片"
    : "模型列表可访问，但未找到填写的模型代码。尚未验证生图，本次未生成图片";
}

export function textTestTimeout(seconds: number) {
  return seconds / 60 + " 分钟内未收到模型有效输出，可在高级设置延长等待时间";
}

// Only promise automatic selection if the saved model actually resolves
// as the default. A manually assigned model can take precedence.
export function savedModelMessage(
  app: ApplicationState,
  scene: "text" | "image",
  code: string,
  editing: boolean,
) {
  if (editing) return "模型已更新";
  const rows = scene === "image"
    ? app.imageModels.configured()
    : app.models.profiles.list();
  const enabled = rows.filter((row) => row.enabled);
  if (!enabled.some((row) => row.code === code))
    return "模型已保存，启用后即可使用";
  const slot = scene === "image" ? "image_generation" : "text_assist";
  if (enabled.length === 1 && app.models.slots.resolve(slot) === code)
    return "模型已保存。这是第一个可用的该用途模型，相关 AI 功能会自动使用它";
  return "模型已保存，已加入列表。要让某个功能用它，在上方「默认模型」里选";
}
