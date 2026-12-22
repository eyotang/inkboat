import { rankCategories } from "./rankFilters.ts";
import { charts, type Chart } from "./charts.ts";
import { fanqieKinds, type fanqieScope } from "./fanqie.ts";
import { qidianKinds, type qidianSource } from "./qidian.ts";

export type FeedbackContext = readonly (readonly [string, string])[];
type RankScope = {
  fan: ReturnType<typeof fanqieScope>;
  qi: ReturnType<typeof qidianSource>;
  chart: Chart;
  female: boolean;
  category: string;
};
function rankLabels({ fan, qi, chart, female }: RankScope) {
  const girl = fan?.girl ?? qi?.girl ?? female;
  const platformName = fan ? "番茄小说网" : qi ? "起点中文网" : "七猫小说网";
  const rankTypeLabel = fan
    ? fanqieKinds[fan.kind]
    : qi
      ? qidianKinds[qi.kind]
      : charts[chart];
  return {
    girl,
    platformName,
    rankTypeLabel,
    genderLabel: girl ? "女频" : "男频",
  };
}
function rankCategory(scope: RankScope) {
  return scope.fan?.category === "全部"
    ? "全部分类"
    : scope.fan?.category || scope.category.trim() || "全部";
}
export function rankSubtitle(scope: RankScope, day: string) {
  const { platformName, rankTypeLabel, genderLabel } = rankLabels(scope);
  return [
    platformName,
    rankTypeLabel,
    genderLabel,
    rankCategory(scope),
    day || "最新",
  ].join(" · ");
}
export function rankCsvName(scope: RankScope, metric: string, day: string) {
  const { platformName, rankTypeLabel, genderLabel } = rankLabels(scope);
  const category = rankCategory(scope);
  return `${platformName}${rankTypeLabel}${genderLabel}${metric}排行榜_${category}_${day}.csv`
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
}
export function rankFeedback(
  data: RankScope & {
    query: string;
    day: string;
    compareDay: string;
  },
): FeedbackContext {
  const { fan, qi, chart } = data;
  const { girl, platformName, rankTypeLabel, genderLabel } = rankLabels(data);
  const keyword = data.query.trim();
  const type = fan
    ? fan.kind === 2
      ? "reading"
      : "new"
    : qi
      ? { hotsales: "hotsale", yuepiao: "monthTicket", newauthor: "newauthor" }[
          qi.kind
        ]
      : { 1: "hot", 2: "new", 4: "collect" }[chart];
  // Preserve the original route's order and labels, including unmapped query keys.
  const entries: [string, string][] = [
    ...Object.entries({ from: "novelRank" }),
    ["平台", fan ? "fanqie" : qi ? "qidian" : "qimao"],
    ["platformName", platformName],
    ["榜单类型", type],
    ["rankTypeLabel", rankTypeLabel],
    ["男女频", girl ? "female" : "male"],
    ["genderLabel", genderLabel],
    [
      "分类编码",
      fan
        ? fan.category !== "全部"
          ? fan.code
          : ""
        : (rankCategories(qi ? "qidian" : "qimao", girl).find(
            (c) => c.name === data.category,
          )?.code ?? ""),
    ],
    ["categoryName", data.category.trim() || fan?.category || "全部"],
    ["搜索词", keyword],
    ["bookTitle", keyword],
    ["日期", data.day],
    ["compareDate", data.compareDay],
  ];
  return entries.filter(([, value]) => value);
}
export function feedbackPreview(
  title: string,
  description: string,
  context: FeedbackContext,
) {
  const lines = [
    "问题标题：" + (title.trim() || "未填写"),
    "问题描述：",
    description.trim() || "未填写",
  ];
  if (context.length)
    lines.push(
      "",
      "上下文信息：",
      ...context.map(([label, value]) => "- " + label + "：" + value),
    );
  return lines.join("\n");
}
