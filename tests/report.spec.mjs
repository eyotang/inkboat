import test from "node:test";
import assert from "node:assert/strict";
import { studyPlan } from "../src/core/report.ts";
import { validateSkills } from "../src/core/skills.ts";
test("报告只使用当前章节和对应版本的汇总", () => {
  const book = {
    name: "港口",
    chapters: [
      { title: "甲", body: "私密" },
      { title: "乙", body: "雾" },
    ],
    runs: [],
  };
  const plan = () => studyPlan(book, (x) => x);
  assert.equal(plan().markdown(), "");
  for (const output of ["首章解析", "次章解析"])
    book.runs.push({ study: plan().left.text, output, task: "拆解" });
  book.runs.push({
    study: plan().summary,
    output: "终章总结",
    task: "全书报告",
  });
  assert.match(plan().markdown(), /终章总结/);
  assert.doesNotMatch(plan().markdown(), /私密/);
  book.chapters[1].body = "更改";
  assert.match(plan().markdown(), /首章解析/);
  assert.doesNotMatch(plan().markdown(), /终章总结|次章解析|更改/);
});
test("非法重名或空技能拒绝载入", () => {
  const s = { name: "技能", summary: "", enabled: true, body: "写" };
  validateSkills([s]);
  for (const list of [
    [s, s],
    [{ ...s, name: "a b" }],
    [null],
    [{ ...s, body: " " }],
  ])
    assert.throws(() => validateSkills(list));
});
import { claimStudy } from "../src/core/report.ts";
test("同卷和跨卷同题同文独立记账、换序重开及重拆", () => {
  for (const volume of ["卷一", "卷二"]) {
    let book = {
      name: "海",
      chapters: [
        { title: "空", body: " " },
        { title: "同", body: "同文", volume: "卷一" },
        { title: "同", body: "同文", volume },
      ],
      runs: [],
    };
    const plan = () => studyPlan(book, (x) => x);
    const record = (output) => {
      const { chapter, text } = plan().left;
      book.runs.unshift({
        task: "拆解",
        study: text,
        studyId: claimStudy(book, chapter),
        output,
      });
    };
    record("甲解析");
    book = JSON.parse(JSON.stringify(book));
    assert.equal(plan().done, 1);
    assert.match(plan().markdown(), /2. 同\n\n甲解析/);
    record("乙解析");
    assert.equal(plan().done, 2);
    book.runs.unshift({
      task: "全书报告",
      study: plan().summaryKey,
      output: "旧汇总",
    });
    assert.match(plan().markdown(), /旧汇总/);
    book.chapters.reverse();
    assert.match(plan().markdown(), /1. 同\n\n乙解析/);
    for (const key of ["title", "body"]) {
      book.chapters[0][key] += "改";
      assert.equal(plan().done, 1);
      assert.doesNotMatch(plan().markdown(), /旧汇总|乙解析/);
      record("乙解析");
      assert.equal(plan().done, 2);
      assert.doesNotMatch(plan().markdown(), /旧汇总/);
    }
  }
});
test("旧拆解记录仅在唯一章匹配时兼容", () => {
  const b = { name: "海", chapters: [{ title: "同", body: "正文" }], runs: [] };
  const plan = () => studyPlan(b, (x) => x);
  b.runs.push({ task: "拆解", study: plan().left.text, output: "旧报告" });
  assert.equal(plan().done, 1);
  b.chapters.push({ ...b.chapters[0] });
  assert.equal(plan().done, 0);
});
