import test from "node:test";
import assert from "node:assert/strict";
import {
  typedAt,
  typedText,
  writingTime,
  planProgress,
  duration,
  dailyTarget,
  panelPosition,
} from "../src/core/writingPlan.ts";

test("停笔两秒开始累计空闲，十秒后才切换提示", () => {
  assert.deepEqual(writingTime(null, 95000, 50), {
    status: "静待落笔",
    words: 0,
    speed: 0,
    writing: 0,
    idle: 0,
  });
  const first = typedAt(null, 15000);
  assert.equal(writingTime(first, 15999, 7).speed, 0);
  assert.equal(writingTime(first, 17000, 7).idle, 0);
  assert.equal(writingTime(first, 25000, 7).status, "静心书写中");
  assert.deepEqual(writingTime(first, 25001, 7), {
    status: "笔尖小憩",
    words: 7,
    speed: 12600,
    writing: 2,
    idle: 8,
  });
});
test("合并多次短暂停顿后从系统休眠恢复，重新落笔不重置会话", () => {
  let t = typedAt(null, 0);
  t = typedAt(t, 1500);
  t = typedAt(t, 4200);
  t = typedAt(t, 6600);
  assert.equal(writingTime(t, 7000, 12).idle, 1);
  const wake = writingTime(t, 3600000, 25);
  assert.equal(wake.writing + wake.idle, 3600);
  assert.equal(wake.writing, 8);
  assert.equal(wake.status, "笔尖小憩");
  t = typedAt(t, 3600000);
  assert.equal(writingTime(t, 3601000, 25).idle, wake.idle);
  assert.equal(writingTime(t, 3601000, 25).writing, 9);
  assert.equal(writingTime(t, 3601000, 25).speed, 10000);
  assert.equal(writingTime(t, 100, 25).idle, wake.idle);
  assert.equal(duration(wake.idle), "00:59:52");
  assert.equal(duration(360001), "100:00:01");
});
test("只有实际插入文字才开计时，覆盖原文也能重新计时", () => {
  for (const [before, after] of [
    ["开头", "开"],
    ["\n风来", "风来"],
    ["日月", "日 \n月"],
    ["甲乙", "甲乙"],
    ["信封", ""],
  ])
    assert.equal(typedText(before, after), false);
  for (const [before, after] of [
    ["", "信"],
    ["日月", "星月"],
    ["云上有舟", "云有雾"],
    ["星", "星。"],
    ["今天", "今🌙天"],
  ])
    assert.equal(typedText(before, after), true);
});
test("同稿复核净增、墨环弧度和达成印章，进度百分比与弧度独立取整", () => {
  const p = planProgress(200, 107);
  assert.equal(p.raw, 54);
  assert.equal(p.degrees, 192.6);
  assert.equal(p.remaining, 93);
  assert.equal(p.footer.join(""), "今日已完成 54%，笔耕不辍");
  assert.equal(Math.round(p.tip.x * 10) / 10, 136.3);
  assert.equal(planProgress(4000, 89).tip, null);
  assert.equal(planProgress(100, 50).tip.y, 23);
  assert.equal(
    planProgress(100, 100).footer.join(""),
    "今日计划达成，笔耕不辍",
  );
  const over = planProgress(100, 107);
  assert.equal(over.tip, null);
  assert.equal(over.degrees, 360);
  assert.equal(over.percent, 100);
  assert.equal(over.raw, 107);
  assert.equal(over.achieved, true);
  assert.equal(over.remaining, 0);
  assert.equal(over.footer.join(""), "今日超额 7%，笔耕不辍");
});
test("旧账缺值、没有目标、尚未动笔分开显示", () => {
  const missing = planProgress(4000, null);
  assert.equal(missing.available, false);
  assert.equal(missing.footer[0], "今日部分旧记录无法补算");
  assert.equal(planProgress(0, 8000).achieved, false);
  assert.equal(planProgress(0, 0).footer.join(""), "设个今日计划，落笔生花");
  assert.equal(planProgress(4000, 0).footer.join(""), "今日尚未动笔，静待墨香");
});
test("计划编辑器范围、取整与拖动边界", () => {
  for (const [input, expected] of [
    ["", null],
    ["不对", null],
    ["-1", null],
    ["0", 100],
    ["1", 100],
    [" 515.99 ", 516],
    ["20001", 20000],
  ])
    assert.equal(dailyTarget(input), expected);
  assert.deepEqual(panelPosition({ x: -20, y: 40 }, 1512, 875), {
    left: 12,
    top: 40,
  });
  assert.deepEqual(panelPosition({ x: 1064, y: 160 }, 850, 540), {
    left: 510,
    top: 12,
  });
  assert.deepEqual(panelPosition({ x: 5000, y: 5000 }, 1512, 875), {
    left: 1172,
    top: 255,
  });
});
