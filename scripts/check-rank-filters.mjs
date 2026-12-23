import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import {
  rankCategories,
  rankMatches,
  rankKeyword,
  rankCategoryLabel,
} from "../src/core/rankFilters.ts";
import { positions, rankCsv } from "../src/core/charts.ts";
import { readRanks, rankFile } from "../src/exchange/rankArchive.ts";
import { rankHomeFilter } from "../src/core/rankHome.ts";
const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", revision + ":src/" + file],
    { encoding: "utf8" },
  );
const store = src("storage/local-rank-store.ts"),
  sources = src("config/rank-sources.ts"),
  view = src("views/NovelRank/index.vue"),
  analysis = src("storage/local-rank-analysis.ts");
const section = (s, a, b) => {
  const start = s.indexOf(a),
    end = s.indexOf(b, start);
  assert(start >= 0 && end > start);
  return s.slice(start, end);
};
const code =
  sources.slice(sources.indexOf("const RANK_SITES")) +
  "\n" +
  section(store, "const toSnapshotMeta", "export const getLocalRankLatestAll") +
  section(view, "const getCategoryDisplay", "\n}") +
  "\n}\n" +
  section(view, "const applySearch", "const clearSearch") +
  analysis.slice(analysis.indexOf("const csvEscape"));
const searchKeyword = { value: "" },
  searchApplied = { value: "" };
let doc;
const old = runInNewContext(
  stripTypeScriptTypes(code.replaceAll("export const ", "const ")) +
    "\n({rankCategoryOptions,getLocalRankLatest,applySearch,getCategoryDisplay,exportLocalRankCsv})",
  {
    Blob,
    searchKeyword,
    searchApplied,
    currentPage: { value: 1 },
    loadLatest: () => {},
    markLocalRankSourceViewed: () => {},
    readNewestSnapshot: () => doc,
    listSourceSnapshotDates: () => [],
  },
);
let filters = 0,
  exports = 0,
  names = 0;
for (const [site, id] of [
  ["qidian", 23],
  ["qimao", 25],
]) {
  for (const gender of ["male", "female"]) {
    const tags = old.rankCategoryOptions(site, gender);
    assert.deepEqual(
      rankCategories(site, gender === "female"),
      JSON.parse(
        JSON.stringify(tags.map(({ code, name }) => ({ code, name }))),
      ),
    );
    if (!tags.length) continue;
    names += tags.length;
    const items = tags.flatMap(({ name }, n) =>
      [0, 1, 2].map((i) => ({
        bookId: String(n * 3 + i + 1),
        rankNo: n * 3 + i + 1,
        bookTitle: "月影" + i,
        authorName: "江风",
        bookUrl: "",
        categoryMainName: i === 0 ? name : null,
        categoryName: i === 1 ? name : "其他",
        categorySubName: i === 2 ? name : "春日",
        metricValue: 30000,
        metricText: "3万",
        rankChange: -1,
      })),
    );
    doc = { sourceId: id, statDate: "2026-04-01", fetchedAt: 1000, items };
    const records = [{ key: "snap:" + id + ":" + doc.statDate, value: doc }];
    const bundle = readRanks({
      [rankFile]: new TextEncoder().encode(
        JSON.stringify({
          db: "ew-local-rank",
          store: "kv",
          keyPath: null,
          records,
        }),
      ),
    });
    const rows = positions(bundle.histories.get(id)[0].rows, []);
    for (const [i, row] of rows.entries())
      assert.equal(rankCategoryLabel(row), old.getCategoryDisplay(items[i]));
    for (const tag of tags) {
      assert.equal(
        rankHomeFilter(site === "qidian" ? "qd23" : "", 1, false, tag.name)
          .categoryCode,
        tag.code,
      );
      for (const keyword of [
        "",
        "月影1 江风",
        tag.name,
        "其他",
        "没有",
        "  " + "云".repeat(55),
      ]) {
        searchKeyword.value = keyword;
        await old.applySearch();
        assert.equal(rankKeyword(keyword), searchApplied.value);
        const params = {
          sourceId: id,
          categoryCode: tag.code,
          keyword: searchApplied.value,
        };
        const { data } = await old.getLocalRankLatest(params);
        const result = rows.filter((row) =>
          rankMatches(row, tag.name, rankKeyword(keyword)),
        );
        assert.equal(
          result.map((x) => x.id).join(),
          data.list.map((x) => x.bookId).join(),
        );
        filters++;
        if (result.length) {
          assert.deepEqual(
            Buffer.from(rankCsv(result)),
            Buffer.from(
              await (await old.exportLocalRankCsv(params)).arrayBuffer(),
            ),
          );
          exports++;
        }
      }
    }
  }
}
console.log(
  "PASS",
  revision,
  names,
  "categories, 4 platform/channel lists,",
  filters,
  "filters,",
  exports,
  "byte-identical CSV files",
);
