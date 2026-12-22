import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  greeting,
  editTime,
  grouped,
  wordLabel,
  sideGroups,
  sideFooter,
  additionalLinks,
} from "../src/core/home.ts";
import { skins } from "../src/core/skin.ts";
import {
  addTerm,
  updateTerms,
  effectiveTerms,
  toggleBuiltin,
} from "../src/core/lexicon.ts";
import { readInvocations, summarizeInvocations } from "../src/core/records.ts";
import { scan } from "../src/core/desk.ts";
import { homeItems, shortcuts } from "../src/core/palette.ts";

test("首页导航覆盖已有入口，跨日问候与字数显示", () => {
  const all = [
    ...sideGroups.flat(),
    ...sideFooter,
    ...additionalLinks,
    ...shortcuts,
  ];
  assert.deepEqual(new Set(all), new Set([...homeItems, "首页", "设置"]));
  assert.equal(greeting(23), "夜深了，创作者。");
  assert.equal(greeting(5), "早安，创作者。");
  assert.equal(greeting(11), "中午好，创作者。");
  const now = Date.now();
  assert.equal(editTime(now - 24 * 3600000, now), "1天前");
  assert.equal(editTime(now - 12 * 60000, now), "12分钟前");
  assert.equal(editTime(now + 3000, now), "刚刚");
  assert.equal(grouped(3123456), "3,123,456");
  assert.equal(wordLabel(12000), "1.2万字");
});

test("旧库补全主题、备份及词库，无法识别的皮肤和类别被拒绝", () => {
  const l = initial();
  for (const key of [
    "paperTone",
    "skin",
    "autoBackup",
    "quotedTerms",
    "termTypes",
    "disabledTerms",
  ])
    delete l.preferences[key];
  const prefs = decode(JSON.stringify(l)).preferences;
  assert.equal(prefs.paperTone, "new");
  assert.equal(prefs.skin, skins[0]);
  assert.equal(prefs.autoBackup, true);
  for (const key of [
    "quotedTerms",
    "termTypes",
    "disabledTerms",
    "autoBackup",
    "skin",
    "paperTone",
  ]) {
    const broken = structuredClone(l);
    broken.preferences[key] = key === "termTypes" ? { a: 9 } : "bogus";
    assert.throws(() => decode(JSON.stringify(broken)));
  }
});

test("内置词禁用和重新启用、单个词条校验、旧格式编辑保留分类", () => {
  const p = structuredClone(initial().preferences);
  toggleBuiltin(p, "雷管");
  assert(!effectiveTerms(p).includes("雷管"));
  assert.equal(addTerm(p, "雷管", 1), "已恢复内置词");
  assert.equal(addTerm(p, "山海 云舟", 3), "已添加自定义词");
  assert.equal(addTerm(p, "风暴", 3), "已添加自定义词");
  updateTerms(p, "风暴，海潮、风暴");
  assert.equal(p.termTypes.风暴, 3);
  assert.equal(
    scan("第一行\n风暴风暴", effectiveTerms(p)),
    "风暴 × 2 · 首见第 2 行",
  );
  updateTerms(p, "海潮");
  assert.deepEqual(p.termTypes, {});
});

test("调用记录只读入完成项并区分失败、取消与未知用量", () => {
  const base = {
    book: "甲",
    bookId: 1,
    task: "润色",
    model: "m",
    start: 1,
    duration: 2,
    image: false,
    inputTokens: 0,
    outputTokens: 0,
  };
  const rows = ["成功", "成功", "失败", "已取消"].map((status) => ({
    ...base,
    status,
  }));
  rows[0].outputTokens = 22;
  assert.deepEqual(
    summarizeInvocations(readInvocations(JSON.stringify(rows))),
    { total: 4, success: 2, failed: 1, unknown: 1, input: 0, output: 22 },
  );
  for (const item of [
    { status: "生成中" },
    { status: "成功", inputTokens: -1 },
    { status: "成功", model: 123 },
  ]) {
    assert.throws(() =>
      readInvocations(JSON.stringify([{ ...base, ...item }])),
    );
  }
});
