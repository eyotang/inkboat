import { fanqieFileSource, fanqieTitle } from "./fanqie.ts";
import { qidianFileSource, qidianTitle } from "./qidian.ts";
import { charts, type Chart } from "./charts.ts";

export type RankFile = { name: string; size: number; time: number };
const rankName = /^rank-([124])-([01])-([0-5])\.json$/;
export const rankFileName = (name: string) =>
  typeof name === "string" &&
  (rankName.test(name) || !!fanqieFileSource(name) || !!qidianFileSource(name));
export function rankLabel(name: string) {
  const fan = fanqieFileSource(name);
  if (fan) return fanqieTitle(fan.code) + " · 跨日历史";
  const source = qidianFileSource(name);
  if (source)
    return (
      qidianTitle(source.code) +
      (source.page ? " · 第 " + source.page + " 页" : " · 跨日历史")
    );
  const match = rankName.exec(name);
  if (!match) return "";
  return (
    (match[2] === "0" ? "男频" : "女频") +
    " · " +
    charts[Number(match[1]) as Chart] +
    " · " +
    (match[3] === "0" ? "跨日历史" : "第 " + match[3] + " 页")
  );
}
export function cleanable(rows: RankFile[]) {
  return rows
    .filter(
      (row) =>
        rankFileName(row.name) &&
        Number.isSafeInteger(row.size) &&
        row.size >= 0 &&
        Number.isFinite(row.time),
    )
    .map((row) => ({ ...row }))
    .sort((a, b) => b.size - a.size);
}
export const categories = [
  "作品与恢复副本",
  "备份与归档",
  "导入源文件",
  "封面与字体",
  "提示词",
  "导出文件",
  "榜单缓存",
  "其他文件",
] as const;
export type Category = (typeof categories)[number];
export type Usage = { name: Category; count: number; bytes: number };
export type DirectoryStats = {
  groups: Usage[];
  bytes: number;
  files: number;
  skipped: number;
};
export function category(relative: string): Category {
  if (rankFileName(relative)) return "榜单缓存";
  if (/^inkboat-(?:library|recovery)\.json$/.test(relative))
    return "作品与恢复副本";
  if (
    /^(?:inkboat-archives-[^/]+\/|(?:inkboat-(?:auto|inc|part)|before-restore|unsaved)-[^/]+\.json$)/.test(
      relative,
    )
  )
    return "备份与归档";
  if (/^(?:source-[a-f0-9]{64}\.zip|legacy-[^/]+\.sqlite)$/.test(relative))
    return "导入源文件";
  if (/^(?:cover-history\.json|font-[^/]+\.bin)$/.test(relative))
    return "封面与字体";
  if (relative.startsWith("砚舟提示词/") || relative.startsWith("砚舟提示词/")) return "提示词";
  if (/^(?:单书导出|砚舟|inkboat)-\d+-[a-z0-9]+\//.test(relative))
    return "导出文件";
  if (
    /^(?:(?:book|cover|qimao|qidian|fanqie|study|journal|砚舟|inkboat|breakdown)-[^/]+\.(?:json|png|csv|txt|zip|md))$/.test(
      relative,
    )
  )
    return "导出文件";
  return "其他文件";
}
export function showBytes(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(2) + " KB";
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(2) + " MB";
  return (bytes / 1024 ** 3).toFixed(2) + " GB";
}
