import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { activity } from "../src/core/calendar.ts";
import {
  trendDates,
  progressPercent,
  dailyAverage,
  chartStep,
} from "../src/core/statistics.ts";

test("月均按本月已过天数和历史月实际天数，含闰年", () => {
  const now = new Date(2024, 2, 2);
  assert.equal(dailyAverage(100, now, now), 50);
  assert.equal(dailyAverage(290, new Date(2024, 1, 1), now), 10);
  assert.equal(dailyAverage(280, new Date(2023, 1, 1), now), 10);
  assert.deepEqual(trendDates(now, 3), ["02/29", "03/01", "03/02"]);
  assert.deepEqual(trendDates(new Date(2026, 0, 1), 2), ["12/31", "01/01"]);
});
test("今日未动笔时保留昨日连续创作，间断后归零", () => {
  const lib = initial();
  const chapter = lib.books[0].chapters[0];
  chapter.days = { "2024-02-28": 8, "2024-02-29": 4 };
  assert.equal(activity(lib, false, new Date(2024, 2, 1)).streak, 2);
  assert.equal(activity(lib, false, new Date(2024, 2, 2)).streak, 0);
});
test("允许关闭分项目标和总目标，负数无效，图表纵坐标有界", () => {
  const lib = initial();
  Object.assign(lib.preferences, { daily: 0, otherDaily: 0, modelDaily: 0 });
  assert.equal(decode(JSON.stringify(lib)).preferences.daily, 0);
  lib.preferences.modelDaily = -1;
  assert.throws(() => decode(JSON.stringify(lib)));
  assert.equal(progressPercent(1, 0), 0);
  assert.equal(progressPercent(203, 200), 100);
  for (const n of [0, 3, 125, 1000000])
    assert.ok(chartStep(n) > 0 && chartStep(n) * 4 >= n);
});
