import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  createTask,
  stage,
  updateProgress,
  updateWords,
} from "../src/core/workflowTask.ts";
import { chapterPrompt } from "../src/core/workflowPlanning.ts";

test("工作流数字、章引用和嵌套候选必须可解码，脏数据不能进入自动写作", () => {
  const lib = initial(),
    owner = lib.books[0],
    c = owner.chapters[0];
  const t = createTask("test", 2);
  owner.workflow = t;
  c.workflowId = "a";
  t.currentChapterId = c.workflowId;
  t.currentChapterTitle = c.title;
  t.chapterNo = 1;
  for (let i = 1; i <= 105; i++) stage(t, String(i));
  updateWords(t, "半章\n");
  updateWords(t, "半章 新");
  assert.equal(t.logs.length, 100);
  assert.equal(t.logs[0].text, "6");
  assert.equal(t.totalGeneratedWords, 3);
  t.finishedChapters = 1;
  updateProgress(t, 1);
  assert.equal(t.progress, 50);
  assert.deepEqual(decode(JSON.stringify(lib)).books[0].workflow, t);
  for (const malformed of [
    { status: "idle" },
    { progress: 200 },
    { storyLinks: ["x"] },
    { totalGeneratedWords: -1 },
    { review: { summary: "建议", issues: 3 } },
    { plot: { title: "错", summary: "x" } },
    { status: "review_required" },
    { checkpoint: { text: "x" } },
    { logs: [null] },
    {
      single: true,
      preRewrite: { body: "abc", version: "x", title: "y", plan: {} },
    },
  ]) {
    owner.workflow = { ...t, ...malformed };
    assert.throws(() => decode(JSON.stringify(lib)));
  }
  owner.workflow = t;
  owner.chapters.push({ ...c });
  assert.throws(() => decode(JSON.stringify(lib)), /自动生文章节标识/);
});

test("本书运行时设置替换初始建书的同名段落，单独写过的备忘与其他材料照常保留", () => {
  const b = initial().books[0],
    c = b.chapters[0];
  c.prosePlan = { summary: "去旧港", detail: "", expanded: false };
  b.notes =
    "港口常年封闭\n\n【核心设定】\n旧约束\n\n【角色卡】\n守塔人\n\n【故事线】\n旧主线";
  b.prosePlan = {
    settings: b.notes,
    targetWords: "",
    chapterTargetWords: "2000",
    perspective: "第三人称",
    volumes: [],
  };
  assert.match(chapterPrompt(b, c), /旧约束/);
  Object.assign(b.prosePlan, {
    writingStyle: "短句",
    narrativeStyle: "倒叙",
    coreSetting: "灯火每日熄灭",
    storyLine: "寻找渡船",
  });
  const updated = chapterPrompt(b, c);
  for (const field of [
    "港口常年封闭",
    "短句",
    "倒叙",
    "灯火每日熄灭",
    "寻找渡船",
    "守塔人",
  ])
    assert.ok(updated.includes(field));
  assert.doesNotMatch(updated, /旧约束|旧主线/);
  b.notes = "作者自己补充";
  assert.match(chapterPrompt(b, c), /作者自己补充/);
});
