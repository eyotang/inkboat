import type { RankingRow } from "./charts.ts";
import { channelCategories } from "./rankingVocabulary.ts";

export function rankCategories(platform: "qidian" | "qimao", girl: boolean) {
  return girl
    ? []
    : Object.entries(channelCategories[platform]).map(([code, name]) => ({
        code,
        name,
      }));
}
export function rankKeyword(value: string) {
  return value.trim().slice(0, 50);
}
export function rankMatches(
  row: RankingRow,
  category: string,
  keyword: string,
) {
  if (
    category &&
    ![
      row.primary,
      row.category,
      row.sourceCategory,
      row.mainCategory,
      row.subCategory,
    ].some((v) => v?.trim() === category)
  )
    return false;
  const name = row.sourceCategory ?? (row.primary || row.category);
  return (
    !keyword ||
    [row.title, row.author, name]
      .join(" ")
      .toLowerCase()
      .includes(keyword.toLowerCase())
  );
}
export function rankCategoryLabel(row: RankingRow) {
  const main = row.mainCategory?.trim();
  const sub = row.subCategory?.trim();
  if (main && sub && main !== sub) return main + "-" + sub;
  return sub || main || row.category || "-";
}
