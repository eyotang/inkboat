import { heat, type RankingRow } from "./charts.ts";
import { type Sample } from "./rankHistory.ts";

// As in getLocalRankLatestAll, choose the first source before sorting by readership.
export function mergeFanqie(rows: RankingRow[][]) {
  const seen = new Set<string>();
  const entries: { row: RankingRow; value: number }[] = [];
  for (const list of rows)
    for (const row of list) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      // Aggregate ranks are assigned afresh after sorting.
      const { sourceRank, ...fields } = row;
      if (fields.sourceCategory === "") fields.sourceCategory = fields.category;
      entries.push({
        row:
          sourceRank === undefined && row.sourceCategory !== "" ? row : fields,
        value: heat(row.value.replaceAll(",", "")) ?? 0,
      });
    }
  return entries.sort((a, b) => b.value - a.value).map((e) => e.row);
}
export function aggregateFanqie(histories: Sample[][], today: string) {
  const byDay = new Map<string, RankingRow[][]>();
  const current: RankingRow[][] = [];
  for (const history of histories) {
    let newest: Sample | undefined;
    for (const sample of history) {
      if (sample.day > today) continue;
      if (!newest || sample.day > newest.day) newest = sample;
      const items = byDay.get(sample.day) ?? [];
      items.push(sample.rows);
      byDay.set(sample.day, items);
    }
    if (newest) current.push(newest.rows);
  }
  const samples = [...byDay.keys()]
    .sort()
    .reverse()
    .map((day) => ({ day, rows: mergeFanqie(byDay.get(day)!) }));
  return { samples, latest: mergeFanqie(current), count: current.length };
}
