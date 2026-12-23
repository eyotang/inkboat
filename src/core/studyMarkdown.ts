// Adapted from the reference implementation 819f83e, storage/local-breakdown.ts and
// views/BookBreakdown/Workbench.vue (AGPL-3.0-only).
import type { book as createBook } from "./library.ts";
import type { studyPlan } from "./report.ts";
import { studyRows } from "./studyWork.ts";

export function reportFilename(title: string, date: Date) {
  const two = (value: number) => String(value).padStart(2, "0");
  const suffix =
    "-拆书报告-" +
    date.getFullYear() +
    two(date.getMonth() + 1) +
    two(date.getDate()) +
    ".md";
  const cleaned = (title || "breakdown")
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f-\x9f]/g, "_")
    .replace(/^\./, "_");
  // Keep the date and extension within the filesystem's component limit.
  const encoder = new TextEncoder();
  let bytes = encoder.encode(suffix).length;
  let name = "";
  for (const c of cleaned) {
    bytes += encoder.encode(c).length;
    if (bytes > 255) break;
    name += c;
  }
  return name + suffix;
}

export function workbenchMarkdown(
  book: ReturnType<typeof createBook>,
  plan: ReturnType<typeof studyPlan>,
) {
  const rows = studyRows(book.chapters, plan);
  const completed = plan.items.filter(
    (row) => row.analysis && rows[row.number - 1]?.state === "已拆",
  );
  if (!completed.length) return "";
  const lines: string[] = [
    `# 《${book.name}》拆书报告`,
    "",
    `- 总字数：${rows.reduce((sum, row) => sum + row.words, 0)}`,
    `- 章节数：${rows.length}`,
    `- 已拆解：${completed.length} 章`,
    "",
  ];
  const report = plan.workbenchReview;
  if (report) {
    lines.push("## 全书汇总");
    if (report.editorNotes)
      lines.push("", "### 编辑手记", "", String(report.editorNotes));
    if (
      Array.isArray(report.outlineRecovery) &&
      report.outlineRecovery.length
    ) {
      lines.push("", "### 大纲反推", "");
      report.outlineRecovery.forEach((item) =>
        lines.push(
          `- ${item.stage}（${item.chapters || ""}）：${item.goal}${item.payoff ? `；兑现：${item.payoff}` : ""}`,
        ),
      );
    }
    if (Array.isArray(report.characterArcs) && report.characterArcs.length) {
      lines.push("", "### 人物弧线", "");
      report.characterArcs.forEach((item) =>
        lines.push(`- ${item.name}：${item.arc}`),
      );
    }
    if (
      Array.isArray(report.foreshadowLedger) &&
      report.foreshadowLedger.length
    ) {
      lines.push("", "### 伏笔账本", "");
      report.foreshadowLedger.forEach((item) =>
        lines.push(
          `- 第${item.plantChapter}章埋设${item.status === "recovered" ? ` → 第${item.payoffChapter}章回收` : "（未回收）"}：${item.item}`,
        ),
      );
    }
    if (
      Array.isArray(report.reusableTechniques) &&
      report.reusableTechniques.length
    ) {
      lines.push("", "### 可复用技巧", "");
      report.reusableTechniques.forEach((item, index) =>
        lines.push(`${index + 1}. ${item}`),
      );
    }
    lines.push("");
  }
  for (const { number, title, analysis } of completed) {
    if (!analysis) continue;
    lines.push(`## 第${number}章 ${title}`, "");
    if (analysis.summary) lines.push(`**细纲**：${analysis.summary}`, "");
    if (analysis.outline?.length) {
      lines.push("**关键节点**：", "");
      analysis.outline.forEach((node) =>
        lines.push(
          `- ${node.title}（${node.startPara ? node.startPara + "-" + (node.endPara ?? node.startPara) + "段" : node.range}）：${node.text}${node.tags?.length ? `【${node.tags.map((tag) => tag.text).join("、")}】` : ""}`,
        ),
      );
      lines.push("");
    }
    if (analysis.rhythm?.length) {
      lines.push("**爽点节奏**：", "");
      analysis.rhythm.forEach((item) =>
        lines.push(
          `- ${item.label}${item.value ? `（${item.value}）` : ""}：${item.desc}`,
        ),
      );
      lines.push("");
    }
    if (analysis.setting?.length) {
      lines.push("**世界观设定**：", "");
      analysis.setting.forEach((item) =>
        lines.push(
          `- ${item.name}${item.type ? `·${item.type}` : ""}：${item.desc}`,
        ),
      );
      lines.push("");
    }
    if (analysis.relations?.length) {
      lines.push("**人物关系**：", "");
      analysis.relations.forEach((item) =>
        lines.push(
          `- ${item.from} → ${item.to}（${item.relation}）：${item.desc}`,
        ),
      );
      lines.push("");
    }
  }
  return lines.join("\n");
}
