import test from "node:test";
import assert from "node:assert/strict";
import { maxToolSteps } from "../src/core/agentLimits.ts";
import { skillProposal } from "../src/core/skillTools.ts";
import { answerAuthor, authorPrompt } from "../src/core/agentQuestions.ts";
import { executeBookTool, parseCall } from "../src/core/bookTools.ts";
import { decode, initial } from "../src/core/library.ts";
import { dialogue } from "../src/core/studio.ts";
import { menuTrigger } from "../src/core/agentMenu.ts";

test("作者提问只允许选择与文字，拒绝伪造权限、选项和嵌套表单", () => {
  const base = {
    question: "开头？",
    afterAnswer: "continue",
    options: [{ title: "甲" }, { title: "乙" }],
  };
  for (const bad of [
    { kind: "confirm" },
    { multiple: 1 },
    { afterAnswer: "yes" },
    { question: " " },
    { options: [{ title: "执行", input: true }] },
    { options: Array(9).fill({ title: "甲" }) },
    { options: [{ title: "", description: "甲" }] },
    { card: { type: "skill-script" } },
  ]) {
    assert.throws(() => parseCall("test", "ask_author", { ...base, ...bad }));
  }
  const p = authorPrompt(base);
  for (const bad of [[-1], [2], [0, 1], [0, 0], []])
    assert.throws(() => answerAuthor(p, bad, "", "continue"));
  assert.equal(
    JSON.parse(answerAuthor(p, [], "  文字  ", "pause").result).text,
    "文字",
  );
  assert.throws(() => answerAuthor(p, [1], "字".repeat(4001), "pause"));
  assert.throws(() =>
    executeBookTool(
      initial().books[0],
      [],
      parseCall("test", "ask_author", base),
    ),
  );
});
test("原版 read_book 分组按参数和会话隔离，查询记忆仅返回命中行", () => {
  const b = initial().books[0];
  b.agentContext.记忆 = "看海\n过桥";
  b.agentContext.故事状态 = "船在海上\n未公开";
  const r = (thread, title, removed = false) => ({
    turn: { thread, question: "旧问题", removed },
    revision: { key: 2, title },
    output: "未采用候选文字",
  });
  b.runs = [r("a", "甲"), r("b", "乙"), r("a", "已删除", true)];
  const read = (view, extra = {}) =>
    JSON.parse(
      executeBookTool(
        b,
        [],
        parseCall("check", "read_book", { view, ...extra }),
        0,
        "a",
      ),
    );
  assert.equal(read("chapters").目录[0].chapterId, "1");
  assert.equal(read("references").可用数, 0);
  assert.equal(read("drafts").drafts.length, 1);
  assert.equal(read("state").drafts[0].title, "甲");
  assert.equal(read("state").turns, 1);
  assert.equal(JSON.stringify(read("state")).includes("未采用候选文字"), false);
  for (const view of [null, "constructor", ["state"], "delete"])
    assert.throws(() => read(view));
  assert.throws(() => read("state", { fromChapter: 1 }));
  assert.deepEqual(
    JSON.parse(
      executeBookTool(b, [], parseCall("q", "read_memory", { query: "海" })),
    ),
    { 记忆: "看海", 故事状态: "船在海上" },
  );
});
test("技能候选拒绝异常附件、未读的替换目标及章节混合参数", () => {
  const skill = {
    kind: "skill",
    name: "海风",
    description: "只用于写景",
    instructions: "不要评判",
  };
  for (const extra of [
    { files: [{ path: "scripts/index.js" }] },
    { replaceId: " " },
    { files: [{ path: "scripts/../other.js", content: "示例" }] },
    { chapterId: "1" },
    { name: "a/b" },
    { name: "" },
    { instructions: "" },
  ])
    assert.throws(() => parseCall("t", "save_draft", { ...skill, ...extra }));
  const call = parseCall("t", "save_draft", skill);
  const { kind, ...fields } = skill;
  assert.throws(
    () => skillProposal({ ...fields, replaceId: "海风" }, [], [], (s) => s),
    /原文件/,
  );
  assert.throws(() => executeBookTool(initial().books[0], [], call));
  assert.throws(() =>
    parseCall("t", "save_draft", { kind: "unknown", name: "甲" }),
  );
});
test("标题和选择记录校验，未采用技能与暂停提示不混入下一轮正文", () => {
  const lib = initial();
  const turn = { thread: "a", question: "起点", decisions: ["从海边启程"] };
  const run = {
    turn,
    task: "写作对话",
    model: "fixture",
    inputTokens: 0,
    outputTokens: 0,
    applied: false,
    time: 1,
    output: "状态提示",
  };
  lib.books[0].runs = [run];
  for (const invalid of [
    { title: "题".repeat(81) },
    { pinned: "yes" },
    { decisions: [7] },
    { decisions: Array(maxToolSteps + 1).fill("过多") },
    { skill: { name: "缺字段" } },
    { paused: 1 },
  ]) {
    run.turn = { ...turn, ...invalid };
    assert.throws(() => decode(JSON.stringify(lib)));
  }
  const prompt = dialogue(
    [
      { ...run, turn: { ...turn, paused: true } },
      {
        ...run,
        turn: { ...turn, skill: { name: "新技能", description: "说明" } },
      },
    ],
    "a",
    "继续",
  );
  assert.equal(JSON.parse(prompt).最近对话.length, 1);
  assert.equal(prompt.includes("状态提示"), false);
  assert.equal(prompt.includes("从海边启程"), true);
});
test("引用菜单仅识别词首符号并保留输入框其余文字", () => {
  assert.equal(menuTrigger("邮箱 a@b.cc"), null);
  assert.equal(menuTrigger("前文 /写作 后文", 6).clean, "前文 后文");
  assert.equal(menuTrigger("文稿 @船").query, "船");
  assert.equal(menuTrigger("$skill:novel-writing 改稿").clean, "改稿");
});
