import { test } from "node:test";
import assert from "node:assert/strict";
import { combine, record, readHistory } from "../src/core/rankHistory.ts";
import { positions, rankCsv, summarize } from "../src/core/charts.ts";
const row = (id, category = "奇幻") => ({
  id,
  title: "=" + id,
  author: "作者",
  category,
  value: "1",
});
test("跨页按首次位置去重、跨日按最近早期样本比较，不以同日重读代替昨天", () => {
  const rows = combine([
    [row("a")],
    [row("a"), row("b")],
    [row("c")],
    [row("d")],
    [row("e")],
  ]);
  assert.equal(rows.length, 5);
  const old = [
    { day: "2026-12-18", rows: [row("b"), row("a", "历史")] },
    { day: "2026-12-19", rows: [row("x")] },
  ];
  const report = record(readHistory(JSON.stringify(old)), {
    day: "2026-12-19",
    rows,
  });
  assert.equal(report.samples.length, 2);
  assert.match(report.summary, /历史 0（-1）/);
  assert.match(report.summary, /奇幻 5（\+4）/);
  assert.match(summarize(rows, report.prior.rows, true), /↑1/);
  assert.match(rankCsv(positions(rows, []), true), /名次.*\n1,'=a,/);
  assert.throws(() => combine([[row("a")]]));
  assert.throws(() => readHistory(JSON.stringify([...old, ...old])));
});
