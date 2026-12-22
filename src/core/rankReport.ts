import type { positions } from "./charts.ts";
import type { analyzeSources } from "./rankAnalysis.ts";
import type { PromptEdits } from "./prompts/catalog.ts";
import { resolvePrompt } from "./prompts/resolve.ts";

type Analysis = Pick<
  ReturnType<typeof analyzeSources>,
  "change" | "distribution" | "total"
>;
export function rankReportMessages(
  edits: PromptEdits | undefined,
  page: {
    context: string;
    rows: ReturnType<typeof positions>;
    metric: string;
    aggregate: boolean;
  },
  analysis: Analysis,
) {
  const rankLines = page.rows.slice(0, 20).map((row) => {
    const delta = page.aggregate ? null : row.change;
    const move =
      delta == null
        ? ""
        : delta > 0
          ? " / 名次↑" + delta
          : delta < 0
            ? " / 名次↓" + Math.abs(delta)
            : " / 名次持平";
    const value = row.metricText ?? row.value;
    const metric = value ? " / " + (page.metric || "指标") + " " + value : "";
    return (
      row.rank +
      ". " +
      row.title +
      " / " +
      (row.author || "佚名") +
      " / " +
      ((row.sourceCategory ?? (row.primary || row.category)) || "未分类") +
      metric +
      move
    );
  });
  const changes = analysis.change.slice(0, 10).map((row) => {
    const n = row.change;
    return (
      row.title +
      " " +
      (n > 0 ? "↑" + n : n < 0 ? "↓" + Math.abs(n) : "—") +
      "（现第" +
      row.rank +
      "）"
    );
  });
  const categories = analysis.distribution
    .slice(0, 8)
    .map(
      (row) =>
        row.name +
        " " +
        ((row.count / analysis.total) * 100).toFixed(0) +
        "%（" +
        row.count +
        " 本）",
    );
  return {
    system: resolvePrompt(edits, "rank-report", "system").text,
    user: [
      "【榜单】" + page.context,
      "【当前榜单】\n" + rankLines.join("\n"),
      changes.length ? "【名次变化】\n" + changes.join("\n") : "",
      categories.length ? "【分类占比】\n" + categories.join("\n") : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}
