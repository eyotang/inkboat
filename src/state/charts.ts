import type { Services } from "./ports";
import { signal } from "nsh";
import {
  charts,
  rankBrief,
  summarize,
  rankCsv,
  type Chart,
  type RankingRow,
} from "../core/charts";
import type { Desktop } from "../persistence/ports";
export function createCharts(disk: Desktop, qimao: Services["qimao"]) {
  const { dataDir, atomic } = disk;
  const ranks = signal(""),
    rankTitle = signal("七猫大热榜"),
    rankPage = signal(1),
    female = signal(false);
  const chart = signal<Chart>(1);
  const preview = signal("");
  const currentRows = signal<RankingRow[]>([]);
  async function exportRanks() {
    if (!dataDir || !currentRows().length) return;
    const path =
      dataDir +
      "/qimao-" +
      chart() +
      "-" +
      rankPage() +
      "-" +
      Date.now() +
      ".csv";
    try {
      await atomic(path, rankCsv(currentRows()));
      ranks.set(ranks() + "\n已导出 " + path);
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      ranks.set(ranks() + "\n导出失败");
    }
  }
  let requestId = 0;
  async function loadRanks(girl: boolean, page: number, kind: Chart = chart()) {
    if (page < 1 || page > 5) return;
    chart.set(kind);
    preview.set("");
    currentRows.set([]);
    female.set(girl);
    rankPage.set(page);
    rankTitle.set(
      "七猫" +
        charts[kind] +
        " · " +
        (girl ? "女频" : "男频") +
        " · 第 " +
        page +
        " 页",
    );
    const id = ++requestId;
    ranks.set("正在读取");
    try {
      const result = await qimao(girl, page, kind);
      const path =
        dataDir + "/rank-" + kind + "-" + Number(girl) + "-" + page + ".json";
      let previous: RankingRow[] = [];
      if (dataDir)
        try {
          const rows = JSON.parse(await disk.readText(path));
          if (Array.isArray(rows) && rows.every((r) => r?.id)) previous = rows;
        } catch {}
      if (id !== requestId) return;
      currentRows.set(result);
      ranks.set(summarize(result, previous));
      if (dataDir)
        try {
          await atomic(path, JSON.stringify(result));
        } catch {
          if (id === requestId) ranks.set(ranks() + "\n本次记录未缓存");
        }
    } catch {
      if (id === requestId) ranks.set("七猫读取失败，请重试");
    }
  }

  return {
    ranks,
    rankTitle,
    rankPage,
    female,
    chart,
    currentRows,
    preview,
    prepare: () =>
      preview.set(
        currentRows().length ? rankBrief(rankTitle(), currentRows()) : "",
      ),
    exportRanks,
    loadRanks,
  };
}
