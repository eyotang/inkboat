import type { Feature } from "./palette.ts";

export const menuIds = {
  首页: "home",
  我的作品: "books",
  "Agent 写作": "agentPi",
  工作流建书: "workflowBook",
  码字统计: "writeStatistics",
  榜单风向: "novelRank",
  书籍检索: "bookSearch",
  竞品拆书: "breakdown",
  灵感素材: "inspiration",
  模型管理: "byokModels",
  提示词管理: "prompts",
  问题反馈: "feedback",
  检查更新: "updates",
} as const satisfies Partial<Record<Feature, string>>;

export const sideGroups: readonly (readonly Feature[])[] = [
  ["首页", "我的作品", "Agent 写作", "工作流建书", "码字统计"],
  ["榜单风向", "书籍检索", "竞品拆书", "灵感素材"],
  ["模型管理", "提示词管理"],
];
export const sideFooter: readonly Feature[] = ["问题反馈", "检查更新", "设置"];
export const additionalLinks: readonly Feature[] = [
  "工作流历史",
  "听书",
  "参考与素材",
  "备份与恢复",
  "微信机器人",
];
export const poems = [
  "且将新火试新茶，诗酒趁年华。",
  "长风破浪会有时，直挂云帆济沧海。",
  "山重水复疑无路，柳暗花明又一村。",
  "沉舟侧畔千帆过，病树前头万木春。",
  "会当凌绝顶，一览众山小。",
  "莫愁前路无知己，天下谁人不识君。",
  "路漫漫其修远兮，吾将上下而求索。",
  "千磨万击还坚劲，任尔东西南北风。",
];

export function greeting(hour: number) {
  const phrase =
    hour < 5 || hour >= 23
      ? "夜深了"
      : hour < 11
        ? "早安"
        : hour < 14
          ? "中午好"
          : hour < 18
            ? "下午好"
            : "晚上好";
  return phrase + "，创作者。";
}
export function editTime(stamp: number, now = Date.now()) {
  const date = new Date(stamp);
  if (!stamp || !Number.isFinite(date.getTime())) return "暂无更新";
  const minutes = Math.floor((now - stamp) / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return minutes + "分钟前";
  if (minutes < 1440) return Math.floor(minutes / 60) + "小时前";
  const offset = date.getTimezoneOffset() - new Date(now).getTimezoneOffset();
  const days = Math.floor((minutes + offset) / 1440);
  if (days < 30) return days + "天前";
  return [date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("/");
}
export function wordLabel(n?: number | null) {
  if (n === null) return "—";
  const words = Math.max(0, n || 0);
  return words >= 10000 ? (words / 10000).toFixed(1) + "万字" : words + "字";
}
export function homeProgress(value: number | null, target: number) {
  const goal = target || 4000;
  const percent =
    value === null ? 0 : Math.min(100, Math.round((value / goal) * 100));
  return { goal, percent };
}
export function homeShare(manual: number | null, ai: number | null) {
  if (manual === null || ai === null) return "—";
  const total = manual + ai;
  return (total ? Math.round((ai / total) * 100) : 0) + "%";
}
export const grouped = (n: number | null) =>
  n === null ? "—" : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
