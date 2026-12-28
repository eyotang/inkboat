import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter } from "../src/core/library.ts";
import {
  stageStudySource,
  existingStudy,
  studyImportSummary,
} from "../src/core/studyImport.ts";
const sample = (name = "夜航", body = "第一行\n第 二 行") => {
  const value = book(1);
  value.name = name;
  value.chapters = [{ ...chapter(1), title: "灯火", body }];
  return value;
};
test("查重排除作者原稿，不能按进度合并异名或有空白差异的旧稿", () => {
  const original = sample(),
    one = sample(),
    two = sample("第二份"),
    input = sample("重命名", "第一行第二行");
  Array.from(stageStudySource(one));
  Array.from(stageStudySource(two));
  const find = () =>
    existingStudy([original, one, two], input, (item) =>
      item === original ? 9 : item === two ? 1 : 0,
    );
  assert.equal(find(), undefined);
  two.chapters[0].body += "改稿";
  assert.equal(find(), undefined);
  one.chapters[0].title = "其他章题";
  assert.equal(find(), undefined);
});
test("统计以 Unicode 字符计数，保留原项目标签、角色与失败状态", () => {
  const value = sample("夜航", " \n𠀀文！\t");
  Array.from(stageStudySource(value));
  Object.assign(value.studyProject, {
    author: "船娘",
    mood: "轻快",
    names: ["渡客", "船娘"],
    tags: ["旧案"],
  });
  const info = studyImportSummary(value, "失败");
  assert.deepEqual(
    info.stats.map(([, v]) => v),
    ["3 字", "1 章", "2 人", "轻快"],
  );
  assert.equal(info.progress, "失败，可重试");
  assert.equal(info.author, "船娘");
  assert.deepEqual(info.tags, ["旧案"]);
  value.chapters[0].body = "渡".repeat(12100);
  assert.equal(studyImportSummary(value, "已完成").stats[0][1], "1.2 万字");
});
test("按八章分批生成独立项目和章节编号，取消时不改原书", () => {
  const a = sample(),
    b = sample();
  const expand = () => Array.from({ length: 17 }, (_, i) => chapter(i + 1));
  a.chapters = expand();
  b.chapters = expand();
  const stage = stageStudySource(a);
  assert.equal(stage.next().value, 47);
  stage.return();
  assert.equal(a.chapters.filter((c) => c.studyChapterId).length, 8);
  assert.equal(b.studyProject, undefined);
  assert.deepEqual([...stageStudySource(b)], [47, 94]);
  assert.notEqual(a.studyProject.id, b.studyProject.id);
  assert.equal(new Set(b.chapters.map((c) => c.studyChapterId)).size, 17);
});
