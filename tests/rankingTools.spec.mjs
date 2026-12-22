import test from "node:test";
import assert from "node:assert/strict";
import {
  rankingBoards,
  rankingCatalog,
  catalogScope,
  resolveRankings,
  localOnly,
} from "../src/core/rankingCatalog.ts";
import { rankingEvidence } from "../src/core/rankingEvidence.ts";
import { validateRanking } from "../src/core/rankingTools.ts";
import { parseCall, toolTitle } from "../src/core/bookTools.ts";
const query = {
  platform: "qidian",
  audience: "male",
  category: "仙侠",
  rankType: "monthTicket",
};
const day = "2025-02-27";
const today = "2025-02-28";
const label = "查看起点男频仙侠月票榜";
const list = (args = {}) =>
  rankingCatalog(
    args,
    catalogScope(args).matches,
    new Map([[24, day]]),
    today,
    true,
  );
test("84 个启用源与原版目录一致，名称、频道、分类代码均可往返", () => {
  const catalog = list();
  assert.equal(catalog.contentsRead, false);
  assert.deepEqual(
    catalog.groups.map((g) => g.sourceCount),
    [74, 5, 5],
  );
  assert.equal(catalog.matchingSourceCount, 84);
  assert.equal(new Set(rankingBoards.map((b) => b.file)).size, 84);
  assert.equal(new Set(rankingBoards.map((b) => b.id)).size, 84);
  for (const g of catalog.groups) {
    for (const source of g.sources) {
      const matches = resolveRankings(
        { queries: [source.query] },
        "所有榜单由你决定",
        false,
      ).matches;
      assert.equal(matches.length, 1);
      assert.equal(matches[0].board.platform, g.siteCode);
      assert.equal(matches[0].board.rankType, source.rankType);
    }
  }
  const filtered = list({
    platform: "起点中文网",
    audience: "男频",
    category: "chanId22",
    rankType: "月票榜",
  });
  assert.equal(filtered.matchingSourceCount, 1);
  assert.deepEqual(filtered.groups[0].sources[0].query, query);
  assert.equal(filtered.groups[0].channels[0].latestDate, day);
  assert.equal(
    list({ platform: "fanqie", category: "1_2_1014", rankType: "new" })
      .groups[0].sources[0].query.category,
    "都市高武",
  );
  assert.equal(
    catalogScope({ platform: "番茄", audience: "男频", category: "自造分类" })
      .notice.needsCategoryMapping,
    true,
  );
  assert.equal(
    list({ platform: "七猫", audience: "女频", rankType: "collect" })
      .matchingSourceCount,
    0,
  );
});
test("原版三个工具的参数约束，不接收内部编号、虚构授权、日期溢出或空范围", () => {
  const valid = {
    mode: "overview",
    queries: [query],
    limit: 20,
    offset: 0,
    countTerms: ["月"],
    date: day,
  };
  for (const name of ["list_rankings", "read_rankings", "refresh_rankings"]) {
    const args =
      name === "list_rankings"
        ? {}
        : name === "refresh_rankings"
          ? { queries: [query] }
          : valid;
    assert.match(toolTitle(parseCall("t", name, args)), /榜单/);
  }
  for (const args of [
    { sourceId: 24 },
    { sourceIds: [24] },
    { rankingPolicy: { cacheOnly: false } },
    { queries: [] },
    { queries: [{ ...query, refresh: true }] },
    { queries: [{ ...query, category: "" }] },
    { limit: 0 },
    { limit: 21 },
    { offset: -1 },
    { date: "2025-02-29" },
    { compareDate: "未知" },
    { mode: "random" },
    { itemIds: ["x", "x"] },
    { excludeKeys: Array(101).fill("x") },
    { countTerms: [""] },
    { countTerms: ["x".repeat(41)] },
  ])
    assert.throws(() => parseCall("t", "read_rankings", args));
  assert.throws(() => validateRanking("refresh_rankings", {}));
  assert.throws(() =>
    validateRanking("refresh_rankings", { queries: [query], cacheOnly: false }),
  );
});
test("缺少范围、单榜多候选、跨平台、频道、分类、榜种越权与本地限制", () => {
  assert.equal(resolveRankings({}, "参考榜单", false).notice.needsScope, true);
  assert.equal(
    resolveRankings({ queries: [query] }, "给我的小说安排一个转折", false)
      .notice.blocked,
    true,
  );
  for (const change of [
    { platform: "qimao", rankType: "hot", category: "都市" },
    { audience: "female", category: "*" },
    { category: "*" },
    { rankType: "hotsale" },
  ]) {
    assert.equal(
      resolveRankings({ queries: [{ ...query, ...change }] }, label, false)
        .notice.blocked,
      true,
    );
  }
  const range = { queries: [{ ...query, rankType: "*" }] };
  assert.equal(
    resolveRankings(range, "看起点男频仙侠榜单", false).notice.candidates
      .length,
    3,
  );
  for (const s of [
    "仅查看本地数据",
    "不要联网更新榜单",
    "严禁抓取",
    "不要使用网络",
    "只读本机已有榜单",
    "离线",
    "local only",
  ]) {
    assert.equal(localOnly(s), true);
    assert.equal(
      resolveRankings({ queries: [query] }, label + "，" + s, true).notice
        .blocked,
      true,
    );
  }
});
const row = (id, title, category = "仙侠", intro = "海风") => ({
  id,
  title,
  author: "甲",
  primary: category,
  category: "古典" + category,
  value: "12万",
  intro,
});
const rows = [
  row("a", "首名", "都市"),
  row("12", "远山", "仙侠", "修行" + "夜".repeat(500) + "END"),
  row("c", "山海录"),
  row("d", "山海录"),
  row("e", "春潮"),
];
const old = [
  { day: today, fetchedAt: 500, rows },
  { day, rows: [rows[1], rows[4]] },
];
const history = new Map([[24, { samples: old, skipped: 0 }]]);
function sample(args) {
  const selected = resolveRankings({}, label, false);
  assert.deepEqual(selected.matches[0].query, query);
  return rankingEvidence(selected.matches, history, args, today, true);
}
test("总榜按主分类过滤，关键词、名次、完整简介与作品编号都保留原日期证据", () => {
  const data = sample({
    keyword: "end",
    compareDate: day,
    countTerms: ["修行", "海风"],
  });
  assert.equal(data.snapshot.sourceTotal, 5);
  assert.equal(data.snapshot.total, 1);
  const first = data.snapshot.items[0];
  assert.equal(first.rankNo, 2);
  assert.equal(first.introLength, 505);
  assert.equal(first.prevRankNo, 1);
  assert.equal(first.rankChangeDelta, -1);
  assert.equal(first.itemId, "24:2025-02-28:2");
  assert.match(first.bookUrl, /qidian.com\/book\/12/);
  assert.equal(data.statistics.count, 1);
  assert.equal(data.categoryFilter.scope, "items_in_total_ranking");
  assert.match(data.citation, /起点中文网.*2025-02-28/);
  const detail = sample({ itemIds: [first.itemId] });
  assert.equal(detail.range.mode, "detail");
  assert.throws(() => sample({ date: day, itemIds: [first.itemId] }), /编号/);
  assert.equal(sample({ date: "2023-02-16" }).snapshot, null);
  assert.equal(
    sample({ compareDate: "2023-02-16" }).comparison.available,
    false,
  );
});
test("窗口分页、跨来源去重与词样本统计不改变原排序", () => {
  const data = sample({
    limit: 3,
    excludeKeys: ["远山|甲"],
    countTerms: ["海风"],
  });
  assert.equal(data.range.nextOffset, 3);
  assert.equal(data.range.sampled, 3);
  assert.equal(data.range.returned, 1);
  assert.equal(data.range.omittedDuplicates.length, 2);
  assert.equal(data.statistics.denominator, 3);
  assert.equal(data.statistics.count, 2);
  assert.equal(sample({ offset: 3 }).snapshot.items[0].rankNo, 5);
  const scope = resolveRankings(
    { queries: [{ ...query, rankType: "*" }], mode: "overview" },
    "参考起点男频仙侠榜单",
    false,
  );
  const all = rankingEvidence(
    scope.matches,
    new Map([
      [23, history.get(24)],
      [24, history.get(24)],
    ]),
    { mode: "overview", offset: 1, limit: 1 },
    today,
    true,
  );
  assert.equal(all.samples[0].range.sampled, 4);
  assert.equal(all.samples[1].range.returned, 0);
  assert.equal(all.samples[2].snapshot, null);
});
