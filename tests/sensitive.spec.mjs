import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  adjacentSensitive,
  scanSensitiveText,
  sensitiveRanges,
  sensitiveSpans,
  addTerm,
  removeTerm,
  lexiconWords,
  toggleBuiltin,
  updateTerms,
  effectiveTerms,
  builtinWords,
} from "../src/core/lexicon.ts";
import { workflowQuality } from "../src/core/workflowQuality.ts";

const lex = (terms = "", termTypes = {}, disabledTerms = []) => ({
  terms,
  termTypes,
  disabledTerms,
});
test("正文命中位置基于 UTF-16，按原扩展保留重叠，统计按词去重且逐处循环", () => {
  const text = "🌊风风风\n风风",
    p = lex("风风、风风风，风风", { 风风: 3 });
  const all = sensitiveRanges(text, p);
  assert.deepEqual(all, [
    { word: "风风风", start: 2, end: 5 },
    { word: "风风", start: 2, end: 4 },
    { word: "风风", start: 3, end: 5 },
    { word: "风风", start: 6, end: 8 },
  ]);
  assert.deepEqual(sensitiveRanges(text, p, 2), all.slice(0, 2));
  assert.deepEqual(sensitiveRanges(text, p, 0), []);
  const report = scanSensitiveText(text, p);
  assert.equal(report.total, 3);
  assert.deepEqual(report.words, ["风风", "风风风"]);
  assert.deepEqual(report.matches[0], {
    word: "风风",
    count: 2,
    type: 3,
    typeLabel: "暴力血腥",
    line: 1,
    first: 2,
  });
  assert.equal(report.matches[1].typeLabel, "其他");
  assert.deepEqual(adjacentSensitive(text, report.matches, null, -1), all[3]);
  assert.deepEqual(adjacentSensitive(text, report.matches, all[1], 1), all[3]);
  assert.deepEqual(adjacentSensitive(text, report.matches, all[3], 1), all[0]);
  assert.deepEqual(adjacentSensitive(text, report.matches, all[0], -1), all[3]);
  assert.equal(adjacentSensitive("", report.matches, all[3], 1), null);
});

test("分类、停用、恢复以及旧版自定义层在重开、状态栏和工作流使用相同词源", () => {
  const data = initial(),
    p = data.preferences;
  const text = "雷管\n\n🌊风暴\n雷管 风暴\n铜铃";
  assert.equal(addTerm(p, "风暴", 5), "已添加自定义词");
  updateTerms(p, "风暴 铜铃 雷管");
  p.termTypes.雷管 = 2;
  assert.equal(
    scanSensitiveText(text, p).matches.find((m) => m.word === "雷管").type,
    2,
  );
  toggleBuiltin(p, "雷管");
  const reopened = decode(JSON.stringify(data)).preferences,
    report = scanSensitiveText(text, reopened);
  assert.deepEqual(
    report.matches.map((m) => [m.word, m.type, m.line, m.count]),
    [
      ["风暴", 5, 3, 2],
      ["铜铃", 0, 5, 1],
    ],
  );
  assert.equal(report.total, 3);
  assert.equal(effectiveTerms(reopened).includes("雷管"), false);
  const issue = workflowQuality(text, 0, reopened).details.find(
    (d) => d.code === "sensitive_words",
  );
  assert.ok(
    issue.message.includes("3 处") &&
      issue.message.includes("风暴×2") &&
      !issue.message.includes("雷管"),
  );
  assert.equal(addTerm(reopened, "雷管", 1), "已恢复内置词");
  assert.equal(scanSensitiveText(text, reopened).total, 5);
  assert.equal(addTerm(reopened, "雷管", 1), "该词已在内置词库");
  assert.equal(scanSensitiveText(text, reopened).total, 5);
  updateTerms(reopened, "风暴");
  assert.equal(
    scanSensitiveText(text, reopened).matches.find((m) => m.word === "雷管")
      .type,
    4,
  );
  assert.equal(
    builtinWords.every(({ word }) => word.length >= 2),
    true,
  );
  assert.equal(
    new Set(builtinWords.map((r) => r.word)).size,
    builtinWords.length,
  );
});

test("超过 500 个自定义词后仍可添加并检查全部词条，按字面匹配特殊符号", () => {
  const words = Array.from({ length: 500 }, (_, i) => "词" + i);
  const raw = words.join(" ") + " 词标记",
    p = lex(raw);
  assert.equal(scanSensitiveText("词标记 雷管", p).total, 2);
  assert.deepEqual(sensitiveRanges("词标记", p), [
    { start: 0, end: 3, word: "词标记" },
  ]);
  assert.equal(p.terms, raw);
  assert.equal(addTerm(p, "风暴", 2), "已添加自定义词");
  updateTerms(p, ".[] a+b __proto__ constructor 🌊舟");
  const actual = scanSensitiveText(
    "第1行\r\n🌊舟.[] a+b __proto__ constructor",
    p,
  );
  assert.ok(actual.matches.every((m) => m.line === 2 && m.type === 0));
  assert.equal(actual.total, 5);
  assert.equal(sensitiveRanges("🌊\n舟", p).length, 0);
  assert.deepEqual(sensitiveRanges("🌊🌊舟", p), [
    { word: "🌊舟", start: 2, end: 5 },
  ]);
});

test("按偏移合并任意词序，并且在密集重复正文中只返回最早的有限个标注", () => {
  const p = lex("照灯 灯照 灯灯 灯灯灯 灯灯灯灯 灯灯灯灯灯 岸灯");
  const text = "灯照岸灯灯灯照灯灯照灯岸灯灯灯灯灯灯灯";
  const expected = effectiveTerms(p)
    .flatMap((word) => {
      const found = [];
      for (
        let start = text.indexOf(word);
        start >= 0;
        start = text.indexOf(word, start + 1)
      )
        found.push({ word, start, end: start + word.length });
      return found;
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  assert.deepEqual(sensitiveRanges(text, p), expected);
  assert.deepEqual(sensitiveRanges(text, p, 13), expected.slice(0, 13));
  assert.deepEqual(
    sensitiveRanges("灯".repeat(1_000_000), p, 8),
    sensitiveRanges("灯".repeat(9), p, 8),
  );
});

test("旧库中的引号按字面保留，单独添加的空格、标点和转义符随分类一起往返", () => {
  const data = initial();
  delete data.preferences.quotedTerms;
  data.preferences.terms = '"船名" 海湾，岸灯、清风';
  const migrated = decode(JSON.stringify(data)),
    p = migrated.preferences;
  const legacy = ['"船名"', "海湾", "岸灯", "清风"];
  assert.equal(p.quotedTerms, false);
  assert.deepEqual(lexiconWords(p), legacy);
  const phrases = [
    "星 海",
    "灯，塔",
    "港、湾",
    '潮,"汐"',
    '"帆\\ 影"',
    "A+B.C",
  ];
  for (const word of phrases)
    assert.equal(addTerm(p, " " + word + " ", 3), "已添加自定义词");
  assert.equal(addTerm(p, "星 海", 4), "该词已在自定义词库");
  const reopened = decode(JSON.stringify(migrated)).preferences;
  assert.deepEqual(lexiconWords(reopened), legacy.concat(phrases));
  const sample = "星海，星  海，灯塔。港湾。\n" + phrases.join("；");
  const report = scanSensitiveText(sample, reopened);
  assert.equal(report.total, phrases.length);
  assert.ok(report.matches.every((m) => m.line === 2 && m.type === 3));
  assert.ok(
    workflowQuality(sample, 0, reopened).details.some(
      (d) => d.code === "sensitive_words" && d.message.includes("6 处"),
    ),
  );
  for (const word of phrases) removeTerm(reopened, word);
  assert.deepEqual(lexiconWords(reopened), legacy);
  assert.deepEqual(reopened.termTypes, {});
  assert.equal(reopened.quotedTerms, false);
});

test("单个词条按输入框的 UTF-16 长度校验，整词删除不影响相近词", () => {
  const p = lex();
  assert.equal(addTerm(p, "风", 1), "请输入 2 至 20 字的单个词条");
  assert.equal(addTerm(p, "🌊", 1), "已添加自定义词");
  assert.equal(addTerm(p, "🌊".repeat(10), 5), "已添加自定义词");
  assert.equal(
    addTerm(p, "🌊".repeat(10) + "舟", 1),
    "请输入 2 至 20 字的单个词条",
  );
  assert.equal(addTerm(p, "江\n山", 1), "请输入 2 至 20 字的单个词条");
  removeTerm(p, "🌊");
  assert.deepEqual(lexiconWords(p), ["🌊".repeat(10)]);
});

test("一段文字里的重叠命中合并为连续波浪线，词条跨文本节点只计数，密集标注覆盖末尾", () => {
  const text = "🌊潮潮潮，星 海。";
  assert.deepEqual(sensitiveSpans(text, ["潮潮", "星 海"]), [
    { start: 2, end: 5 },
    { start: 6, end: 9 },
  ]);
  assert.deepEqual(sensitiveSpans("星 ", ["星 海"]), []);
  assert.deepEqual(sensitiveSpans("海", ["星 海"]), []);
  assert.deepEqual(sensitiveSpans("灯".repeat(150000), ["灯灯", "灯灯灯"]), [
    { start: 0, end: 150000 },
  ]);
  assert.deepEqual(sensitiveSpans("灯灯，".repeat(3000), ["灯灯"]).at(-1), {
    start: 8997,
    end: 8999,
  });
});
