export const referenceTools = ["大纲", "角色", "设定", "时间线"] as const;
export type ReferenceTool = (typeof referenceTools)[number];
export const writingTools = [
  "妙笔",
  "预览",
  ...referenceTools,
  "故事线",
  "词库",
  "灵感",
] as const;
export type WritingTool = (typeof writingTools)[number];
export function isReferenceTool(name: string): name is ReferenceTool {
  return referenceTools.some((item) => item === name);
}
export function panelWidth(width: number, tool?: WritingTool) {
  const min =
    tool === "预览" ? 520 : tool === "时间线" || tool === "故事线" ? 560 : 360;
  return Math.max(
    min,
    Math.min(800, Math.round(Number.isFinite(width) ? width : 384)),
  );
}
export function previewWidth(width: number) {
  return Math.min(430, Math.max(320, Math.round(width / 5) * 5));
}
