import {
  recoverHistory,
  validateRows,
  combine,
  record,
  dayKey,
  type Sample,
} from "../core/rankHistory";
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
  const combined = signal(false);
  const notice = signal("");
  const preview = signal("");
  const currentRows = signal<RankingRow[]>([]);
  async function exportRanks() {
    if (!dataDir) {
      ranks.set("当前环境无文件目录，CSV 导出不可用");
      return;
    }
    try {
      validateRows(currentRows());
    } catch {
      rejectSample();
      return;
    }
    const path =
      dataDir +
      "/qimao-" +
      chart() +
      "-" +
      (combined() ? "all-" + Number(female()) : rankPage()) +
      "-" +
      Date.now() +
      ".csv";
    try {
      await atomic(path, rankCsv(currentRows(), combined()));
      ranks.set(ranks() + "\n已导出 " + path);
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      ranks.set(ranks() + "\n导出失败");
    }
  }
  function rejectSample() {
    preview.set("");
    notice.set("");
    currentRows.set([]);
    ranks.set("榜单数据异常，请重新读取");
  }
  function brief() {
    try {
      validateRows(currentRows());
      return rankBrief(rankTitle(), currentRows(), combined());
    } catch {
      rejectSample();
      return "";
    }
  }
  function consume() {
    const pending = preview();
    preview.set("");
    return pending && pending === brief() ? pending : "";
  }
  let requestId = 0;
  async function collect() {
    const id = ++requestId,
      girl = female(),
      kind = chart(),
      day = dayKey(new Date());
    const path = dataDir + "/rank-" + kind + "-" + Number(girl) + "-0.json";
    preview.set("");
    notice.set("");
    currentRows.set([]);
    combined.set(true);
    rankTitle.set(
      "七猫" + charts[kind] + " · " + (girl ? "女频" : "男频") + " · 前五页",
    );
    const pages: RankingRow[][] = [];
    try {
      for (let page = 1; page <= 5; page++) {
        ranks.set("汇总中 · 第 " + page + " 页");
        pages.push(await qimao(girl, page, kind));
        if (id !== requestId) return;
      }
      if (day !== dayKey(new Date())) throw Error();
      const rows = combine(pages);
      let history: Sample[] = [];
      let skipped = 0;
      if (dataDir) {
        const existing = (await disk.rankFiles()).some(
          (file) => dataDir + "/" + file.name === path,
        );
        if (existing) {
          const recovered = recoverHistory(await disk.readText(path));
          skipped = recovered.skipped;
          history = recovered.rows;
        }
      }
      if (id !== requestId) return;
      const result = record(history, { day, rows });
      validateRows(rows);
      currentRows.set(rows);
      if (skipped) notice.set("已跳过 " + skipped + " 份无效旧样本");
      ranks.set(
        result.summary +
          "\n" +
          summarize(rows, result.prior?.rows ?? [], true) +
          (dataDir ? "" : "\n当前环境不保存跨日样本"),
      );
      if (dataDir)
        try {
          validateRows(rows);
          await atomic(path, JSON.stringify(result.samples));
        } catch {
          if (id === requestId) ranks.set(ranks() + "\n本次汇总未缓存");
        }
    } catch {
      if (id === requestId)
        ranks.set("汇总未完成，请核对网络和历史缓存；没有写入不完整样本");
    }
  }
  async function loadRanks(girl: boolean, page: number, kind: Chart = chart()) {
    if (page < 1 || page > 5) return;
    combined.set(false);
    chart.set(kind);
    preview.set("");
    notice.set("");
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
          validateRows(rows);
          previous = rows;
        } catch {}
      if (id !== requestId) return;
      validateRows(result);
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
    notice,
    collect,
    combined,
    ranks,
    rankTitle,
    rankPage,
    female,
    chart,
    currentRows,
    preview,
    canExport: !!dataDir,
    consume,
    prepare: () => preview.set(brief()),
    exportRanks,
    loadRanks,
  };
}
