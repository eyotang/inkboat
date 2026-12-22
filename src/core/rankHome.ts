import type { Chart } from "./charts.ts";
import { fanqieScope } from "./fanqie.ts";
import { rankingBoards } from "./rankingCatalog.ts";
import { rankCategories } from "./rankFilters.ts";

export function rankHomeFilter(
  code: string,
  chart: Chart,
  girl: boolean,
  category: string,
) {
  const fan = fanqieScope(code);
  if (fan?.category === "全部")
    return {
      siteCode: "fanqie",
      rankType: fan.kind === 1 ? "new" : "reading",
      gender: fan.girl ? "female" : "male",
      sourceId: null,
      categoryCode: null,
      categoryName: null,
    };
  const board = rankingBoards.find((b) =>
    code ? b.code === code : b.chart === chart && b.girl === girl,
  );
  if (!board) throw Error("未知榜单来源");
  const name = fan?.category || category || null;
  const categoryCode = fan
    ? code
    : board.platform === "fanqie"
      ? null
      : (rankCategories(board.platform, board.girl).find((c) => c.name === name)
          ?.code ?? null);
  return {
    siteCode: board.platform,
    rankType: board.rankType,
    gender: board.girl ? "female" : "male",
    sourceId: board.id,
    categoryCode,
    categoryName: name,
  };
}
export type RankHomeFilter = ReturnType<typeof rankHomeFilter>;
export function sameRankHome(a: unknown, b: RankHomeFilter) {
  if (!a || typeof a !== "object") return false;
  const value = a as Record<string, unknown>;
  return (
    ["siteCode", "rankType", "gender", "categoryCode"].every(
      (k) =>
        String(value[k] ?? "") === String(b[k as keyof RankHomeFilter] ?? ""),
    ) && Number(value.sourceId ?? 0) === Number(b.sourceId ?? 0)
  );
}
