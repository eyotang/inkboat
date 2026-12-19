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
