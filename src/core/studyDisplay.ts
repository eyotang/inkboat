import { readJSON } from "./analysis.ts";

// Presentation only. Keep the signed-off request and persisted result untouched.
const labels: Record<string, string> = {
  summary: "本章细纲",
  outline: "关键节点拆解",
  rhythm: "爽点节奏",
  setting: "世界观设定",
  relations: "人物关系",
  golden: "黄金三章深拆",
  hook300: "开篇钩子",
  characterEstablish: "人物塑造",
  coreDilemma: "核心困境",
  anchors: "原文锚点",
  editorNotes: "编辑手记",
  outlineRecovery: "大纲反推",
  characterArcs: "人物弧线",
  foreshadowLedger: "伏笔账本",
  pacingCurve: "爽点强度曲线",
  reusableTechniques: "可借鉴的写法",
  events: "主要事件",
  hooks: "钩子",
  payoffs: "爽点",
  threads: "线索",
  previousChapter: "前章摘要",
  characters: "人物",
  openThreads: "未回收线索",
  narrativeOrder: "章号",
  title: "标题",
  text: "内容",
  score: "强度",
  name: "名称",
  desc: "说明",
  quote: "原文",
  comment: "点评",
  label: "维度",
  value: "评价",
  tags: "标签",
  startPara: "起始段",
  endPara: "结束段",
  chapterNo: "章号",
  truncated: "已截取",
  type: "类型",
  aliases: "别名",
};
function lines(value: unknown, depth: number): string {
  if (value == null || value === "" || depth > 10) return "";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value))
    return value
      .map((v) => lines(v, depth + 1))
      .filter(Boolean)
      .join(depth ? "\n" : "\n\n");
  return Object.entries(value)
    .flatMap(([key, v]) => {
      const label = Object.hasOwn(labels, key) ? labels[key] : key;
      const text =
        key === "拆解" && typeof v === "string"
          ? decode(v, depth + 1)
          : lines(v, depth + 1);
      return text
        ? [depth ? label + " · " + text : "### " + label + "\n\n" + text]
        : [];
    })
    .join(depth ? "　" : "\n\n");
}
function decode(raw: string, depth: number): string {
  if (depth > 10 || !/^\s*(?:\{|\[|\x60\x60\x60)/.test(raw)) return raw;
  try {
    return lines(readJSON(raw), depth) || "没有可展示的内容";
  } catch {
    return raw;
  }
}
export const studyDisplay = (raw: string) => decode(raw, 0);

export function studyMaterial(raw: string) {
  // Older chapter/report prompts put the serialized material after the schema.
  if (
    raw.startsWith("【书名】") ||
    raw.startsWith("【章节】") ||
    raw.startsWith("【各章拆解摘要】")
  )
    return raw;
  const custom = raw.indexOf("\n【材料】\n");
  if (custom >= 0) {
    const [data, ...task] = raw
      .slice(custom + "\n【材料】\n".length)
      .split("\n【任务】");
    return [studyDisplay(data), ...task].join("\n\n");
  }
  if (raw.startsWith("只输出一个 JSON 对象。"))
    return studyDisplay(raw.slice(raw.lastIndexOf("\n") + 1));
  return studyDisplay(raw);
}

export function studyRequestText(body: string) {
  const packet = JSON.parse(body);
  const messages: unknown = packet.messages;
  if (!Array.isArray(messages)) return "";
  return messages
    .filter((m) => m?.role === "user" && typeof m.content === "string")
    .map((m) => studyMaterial(m.content))
    .join("\n\n");
}
