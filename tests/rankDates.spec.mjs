import { test } from "node:test";
import assert from "node:assert/strict";
import {
  recoverHistory,
  readHistory,
  record,
} from "../src/core/rankHistory.ts";
import { summarize } from "../src/core/charts.ts";
const rows = ["1", "2", "3", "4", "5"].map((id) => ({
  id,
  title: "书" + id,
  author: "甲",
  category: "历史",
  value: "1",
}));
const swapped = [rows[1], rows[0], ...rows.slice(2)];
const days = Array.from({ length: 13 }, (_, i) => ({
  day: "2025-02-" + String(i + 1).padStart(2, "0"),
  rows,
}));
for (const day of [
  "2025-02-29",
  "2025-04-31",
  "2025-13-01",
  ["2025-02-28"],
  "2025-00-01",
  "2025-01-00",
  "2025-2-14",
  "0000-01-01",
  "1900-02-29",
]) {
  test("忽略非法日期 " + JSON.stringify(day), () => {
    const parsed = recoverHistory(
      JSON.stringify([...days, { day, rows: swapped }]),
    );
    const result = record(parsed.rows, { day: "2025-03-01", rows });
    const delta = summarize(rows, result.prior.rows, true);
    console.log(
      JSON.stringify(day),
      parsed.skipped,
      result.prior.day,
      result.samples.at(-1).day,
      /[↑↓]/.test(delta),
    );
    assert.equal(parsed.skipped, 1);
    assert.equal(result.prior.day, "2025-02-13");
    assert.equal(result.samples.at(-1).day, "2025-02-01");
    assert.equal(/[↑↓]/.test(delta), false);
    assert.throws(() => readHistory(JSON.stringify([{ day, rows }])));
  });
}
test("闰日保留，非法整包不覆盖", () => {
  for (const day of ["2024-02-29", "2000-02-29"]) {
    const parsed = recoverHistory(JSON.stringify([{ day, rows: swapped }]));
    assert.equal(parsed.skipped, 0);
    assert.equal(
      record(parsed.rows, { day: day.slice(0, 4) + "-03-01", rows }).prior.day,
      day,
    );
  }
  assert.throws(() => recoverHistory("{"));
  assert.throws(() => recoverHistory("{}"));
});
