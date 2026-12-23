import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { rankBookId, rankMetric, metricDelta } from "../src/core/charts.ts";
import {
  readRanks,
  writeRanks,
  rankFile,
} from "../src/exchange/rankArchive.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const vue = execFileSync(
  "git",
  ["-C", referenceRoot, "show", rev + ":src/views/NovelRank/index.vue"],
  { encoding: "utf8" },
);
const code = [
  "formatReading",
  "formatMetricDelta",
  "getBookIdFromItem",
  "toggleCompare",
  "removeCompare",
  "clearCompare",
]
  .map((name) => {
    const start = vue.indexOf("const " + name + " =");
    assert(start >= 0);
    return vue.slice(start, vue.indexOf("\n}", start) + 2);
  })
  .join("\n");
const compareList = { value: [] },
  messages = [];
const push = (m) => messages.push(m);
const ref = runInNewContext(
  stripTypeScriptTypes(code) +
    "\n({formatReading,formatMetricDelta,getBookIdFromItem,toggleCompare,removeCompare,clearCompare})",
  {
    compareList,
    analysisCompetitor: {},
    compareError: {},
    syncAnalysisNotice() {},
    renderAnalysisCharts() {},
    ElMessage: { info: push, warning: push },
  },
);
const numbers = [
  null,
  0,
  1,
  9999,
  10000,
  10500,
  99999999,
  100000000,
  132000000,
  Number.MAX_SAFE_INTEGER,
];
for (const n of numbers) assert.equal(rankMetric(n), ref.formatReading(n));
const deltas = [...numbers, ...numbers.slice(2).map((n) => -n)];
for (const n of deltas) assert.equal(metricDelta(n), ref.formatMetricDelta(n));
console.log(rev, "PASS", numbers.length, "metrics", deltas.length, "deltas");
const items = [
  { bookId: " 10 ", bookUrl: "/book/3" },
  { bookId: 11 },
  { bookUrl: "https://fanqienovel.com/page/12?ref=1" },
  { bookUrl: "/book/13/" },
  { bookUrl: "/shuku/14/" },
  { bookId: "15" },
  { bookId: " ", bookUrl: "/book/name/" },
].map((row, i) => ({
  ...row,
  bookTitle: String(101 + i),
  rankNo: i + 1,
  categoryName: "都市",
  authorName: "甲",
}));
const value = { sourceId: 23, statDate: "2026-04-01", fetchedAt: 1000, items };
const files = {
  [rankFile]: new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-rank",
      store: "kv",
      keyPath: null,
      records: [{ key: "snap:23:" + value.statDate, value }],
    }),
  ),
};
const bundle = readRanks(files),
  snapshot = bundle.histories.get(23)[0];
for (const [i, item] of items.entries()) {
  const id = ref.getBookIdFromItem(item);
  assert.equal(rankBookId(item.bookId, item.bookUrl), id);
  const row = snapshot.rows[i];
  assert.equal(row.missingBookId ? "" : row.id, id);
  ref.toggleCompare(item);
}
ref.toggleCompare(items[0]);
assert.deepEqual(messages, [
  "最多选择5本作品",
  "该作品缺少ID，无法加入对比",
  "已在对比列表",
]);
assert.equal(compareList.value.map((x) => x.bookId).join(), "10,11,12,13,14");
ref.removeCompare("11");
ref.toggleCompare(items[5]);
assert.equal(compareList.value.map((x) => x.bookId).join(), "10,12,13,14,15");
ref.clearCompare();
assert.equal(compareList.value.length, 0);
console.log("PASS reference selection sequence", messages.join(" / "));
writeRanks(files, bundle);
assert.deepEqual(
  JSON.parse(new TextDecoder().decode(files[rankFile])).records[0].value,
  value,
);
snapshot.rows[0].title = "edited";
writeRanks(files, bundle);
assert.equal(
  readRanks(files).histories.get(23)[0].rows.at(-1).missingBookId,
  true,
);
console.log(
  "PASS",
  items.length,
  "IDs, unchanged archive and rebuilt numeric title without ID",
);
