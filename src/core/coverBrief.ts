import { buildPrompt, coverSize } from "./cover.ts";
const field = (maxLength: number) => ({ type: "string", maxLength });
export const coverFields = {
  summary: { ...field(120), minLength: 1 },
  prompt: { ...field(2000), minLength: 1 },
  negativePrompt: field(500),
  style: field(60),
  size: {
    ...field(20),
    enum: ["512x768", "768x1152", "576x1024", "768x1024"],
    default: "768x1024",
  },
};
export function coverBrief(args: Record<string, unknown>) {
  const value = (key: keyof typeof coverFields, required = false) => {
    const s = args[key] ?? "";
    if (
      typeof s !== "string" ||
      (required && !s.trim()) ||
      s.length > coverFields[key].maxLength ||
      s.includes("\0")
    )
      throw Error("请检查封面简报和画面描述");
    return s.trim();
  };
  const summary = value("summary", true),
    style = value("style"),
    negativePrompt = value("negativePrompt");
  const prompt = buildPrompt(value("prompt", true), style, "");
  const dim = args.size === undefined ? "768x1024" : value("size");
  if (!coverFields.size.enum.includes(dim) || prompt.length > 2000)
    throw Error("封面尺寸或描述无效");
  const [w, h] = dim.split("x").map(Number),
    size = coverSize(w, h);
  if (!size) throw Error("请选择可用的封面尺寸");
  return { summary, style, negativePrompt, prompt, size };
}
