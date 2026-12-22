import { test } from "node:test";
import assert from "node:assert/strict";
import { chapter, decode, initial } from "../src/core/library.ts";
import { executeBookTool, parseCall } from "../src/core/bookTools.ts";
import {
  chapterEnd,
  chapterSource,
  adoptChapter,
  prepareChapter,
} from "../src/core/newChapter.ts";
import { dialogue } from "../src/core/studio.ts";
import { digest } from "../src/exchange/archive.ts";
import { createPiTurn, newChapterInstruction } from "../src/core/pi.ts";
import { toolChat } from "../src/services/toolChat.ts";

const hash = (text) => digest(new TextEncoder().encode(text));
function proposed(owner, refs = "[]") {
  const end = chapterEnd(owner);
  assert.equal(end.ready, true);
  const newChapter = {
    title: "第五章　归途",
    verbatim: false,
    base: hash(chapterSource(owner, end, refs)),
    volume: end.volume,
    volumeId: end.volumeId,
    placement: end.placement,
  };
  const r = {
    task: "写作对话",
    time: 1,
    applied: false,
    model: "模拟",
    inputTokens: 1,
    outputTokens: 2,
    turn: { thread: "1", question: "写一章", newChapter },
    output: "候选，未采用前不可回传。",
  };
  owner.runs.unshift(r);
  return r;
}

test("只取最后一卷最近两章，超过六千字符只读结尾，不拆开代理对", () => {
  const owner = initial().books[0];
  owner.volumeNames = ["旧卷", "末卷"];
  owner.chapters = [
    "别卷旧稿",
    "更早稿件",
    "前一章",
    "前部不带🌊" + "风".repeat(5999),
  ].map((body, i) => ({
    ...chapter(i + 1),
    body,
    volume: i ? "末卷" : "旧卷",
  }));
  const prepared = JSON.parse(
    executeBookTool(
      owner,
      [],
      parseCall("a", "prepare_writing", { target: "new_chapter" }),
    ),
  );
  assert.equal(prepared.ready, true);
  assert.equal(prepared.volumeId, "2");
  assert.deepEqual(
    prepared.前文.map((c) => c.chapterId),
    ["3", "4"],
  );
  assert.equal(prepared.前文[1].正文, "风".repeat(5999));
  assert.equal(prepared.前文[1].仅末尾, true);
  assert.equal(prepareChapter(owner, {}, "1").volume, "旧卷");
  assert.equal(prepareChapter(owner, {}, "3").ready, false);
  assert.equal(prepareChapter(owner, {}, "2").placement, "append");
  assert.equal(owner.runs.length, 0);
});

test("候选基于完整前文版本，裁剪外变更、格式变化、改卷、换书、资料变化、另一轮候选均阻止采用", () => {
  for (const mutate of [
    (owner) =>
      (owner.chapters[0].body = "另" + owner.chapters[0].body.slice(1)),
    (owner) => (owner.chapters[0].rich = { type: "doc", content: [] }),
    (owner) => (owner.volumeNames = ["第一卷", "末卷"]),
    (owner) => owner.localBookId++,
    (owner) => (owner.notes = "新设定"),
    (owner) => owner.chapters.push(chapter(2)),
    (owner) =>
      owner.runs.push({
        ...structuredClone(owner.runs[0]),
        turn: { ...owner.runs[0].turn, thread: "2" },
      }),
  ]) {
    const owner = initial().books[0];
    owner.chapters[0].body = "原" + "文".repeat(6600);
    const r = proposed(owner);
    assert.equal(adoptChapter(owner, r, hash, "新资料"), false);
    mutate(owner);
    const previous = structuredClone(owner);
    assert.equal(adoptChapter(owner, r, hash, "[]"), false);
    assert.deepEqual(owner, previous);
  }
});

test("空白末章保留自拟标题和历史；已有富文本、空白字符、待确认前章和逐章任务不被覆盖", () => {
  const b = initial().books[0];
  const c = b.chapters[0];
  c.title = "作者自拟章名";
  c.history = ["旧稿"];
  c.formats = [null];
  const proposal = proposed(b);
  assert.equal(prepareChapter(b, {}).ready, false);
  assert.equal(adoptChapter(b, proposal, hash, "[]"), true);
  assert.equal(adoptChapter(b, proposal, hash, "[]"), false);
  assert.equal(c.body, proposal.output);
  assert.equal(c.title, "作者自拟章名");
  assert.deepEqual(c.history, ["", "旧稿"]);
  c.body = "　";
  assert.equal(chapterEnd(b).placement, "append");
  c.body = "";
  c.rich = { type: "doc", content: [{ type: "paragraph" }] };
  assert.equal(chapterEnd(b).placement, "append");
  c.step = { title: c.title, volume: c.volume, key: "" };
  assert.equal(chapterEnd(b).ready, false);
  c.step = null;
  c.agentKey = 4;
  b.runs.push({
    turn: { thread: "other" },
    revision: { key: 4 },
    applied: false,
  });
  assert.equal(chapterEnd(b).ready, false);
  b.runs.at(-1).revision.declined = true;
  assert.equal(chapterEnd(b).ready, true);
});

test("预建空白章不能绕过前章改稿确认，采纳时再次核对待填章和前章", () => {
  for (const key of [1, 2]) {
    const owner = initial().books[0];
    Object.assign(owner.chapters[0], { agentKey: 1, body: "船已离港" });
    owner.chapters.push({ ...chapter(2), agentKey: 2 });
    const revision = {
      turn: { thread: "other" },
      revision: { key },
      applied: false,
    };
    owner.runs.push(revision);
    const prepared = JSON.parse(
      executeBookTool(owner, [], parseCall("a", "prepare_writing", {})),
    );
    assert.equal(prepared.ready, false);
    assert.match(prepared.message, /改稿候选/);

    revision.turn.removed = true;
    const draft = proposed(owner);
    revision.turn.removed = false;
    const before = structuredClone(owner);
    assert.equal(adoptChapter(owner, draft, hash, "[]"), false);
    assert.deepEqual(owner, before);
    revision.revision.declined = true;
    assert.equal(adoptChapter(owner, draft, hash, "[]"), true);
    assert.deepEqual(
      owner.chapters.map((c) => c.body),
      ["船已离港", draft.output],
    );
  }
});

test("连续预建空章时只取本卷非空前文，准备后改动前章阻止采用", () => {
  const owner = initial().books[0];
  owner.volumeNames = ["旧卷", "末卷"];
  owner.chapters = ["旧卷内容", "早先", "起航", "灯灭", "", "", ""].map(
    (body, i) => ({ ...chapter(i + 1), body, volume: i ? "末卷" : "旧卷" }),
  );
  const prepared = prepareChapter(owner, {});
  assert.equal(prepared.placement, "fill");
  assert.deepEqual(
    prepared.前文.map((c) => c.正文),
    ["起航", "灯灭"],
  );
  const draft = proposed(owner);
  owner.chapters[3].body = "灯亮";
  const before = structuredClone(owner);
  assert.equal(adoptChapter(owner, draft, hash, "[]"), false);
  assert.deepEqual(owner, before);
});

test("新章候选不计入对话上下文，仅在本会话显示状态；拒绝伪造定稿与畸形记录", () => {
  const data = initial(),
    owner = data.books[0],
    r = proposed(owner);
  assert.equal(dialogue(owner.runs, "1", "下一问").includes(r.output), false);
  const drafts = (thread) =>
    JSON.parse(
      executeBookTool(
        owner,
        [],
        parseCall("a", "read_book", { view: "drafts" }),
        0,
        thread,
      ),
    ).drafts;
  assert.deepEqual(drafts("2"), []);
  assert.equal(drafts("1")[0].status, "pending_author_confirmation");
  assert.equal(drafts("1")[0].kind, "new_chapter");
  assert.equal(JSON.stringify(drafts("1")).includes(r.output), false);
  r.turn.newChapter.declined = true;
  assert.equal(drafts("1")[0].status, "dismissed");
  assert.equal(adoptChapter(owner, r, hash, "[]"), false);
  assert.doesNotThrow(() => decode(JSON.stringify(data)));
  for (const mutate of [
    (r) => (r.turn.newChapter.base = ""),
    (r) => (r.turn.newChapter.placement = "overwrite"),
    (r) => (r.turn.newChapter.title = ""),
    (r) => (r.turn.newChapter.verbatim = true),
    (r) => (r.applied = true),
    (r) => (r.output = " "),
    (r) => (r.batchGoals = ["替换现有章节"]),
    (r) => (r.turn.skill = { name: "技能", description: "说明" }),
  ]) {
    const bad = structuredClone(data);
    mutate(bad.books[0].runs[0]);
    assert.throws(() => decode(JSON.stringify(bad)));
  }
});

test("新章和改稿目标互斥，拒绝错误章卷、不完整内容和直接执行提交工具", () => {
  for (const args of [
    { title: "新章" },
    { volumeId: "01", title: "新章" },
    { chapterId: "2", volumeId: "1", title: "新章", baseVersion: 1 },
    { volumeId: "2", title: "新章", plan: " " },
  ]) {
    assert.throws(() => parseCall("id", "write_prose", args));
  }
  for (const args of [
    { title: "章", content: "" },
    { title: "章", content: "字".repeat(150001) },
    { title: "章", content: "正文", bookId: "2" },
  ]) {
    assert.throws(() => parseCall("id", "save_new_chapter_draft", args));
  }
  const call = parseCall("id", "save_new_chapter_draft", {
    title: "章",
    content: "正文",
  });
  assert.throws(() => executeBookTool(initial().books[0], [], call));
});

test("Pi 开始帧和直连写作模型使用相同新章指令，只传核准简报，不带通用工具和对话", async () => {
  const brief = "仅核准的新章材料";
  const steps = [
    {
      call: parseCall("prep", "prepare_writing", {}),
      result: "仅供确认的原始资料",
    },
    {
      call: parseCall("draft", "write_prose", { volumeId: "1", title: "归途" }),
      result: brief,
    },
  ];
  const pending = [
    { type: "request", messages: [{ role: "user", content: brief }] },
    { type: "answer", answer: "船抵达港口。", inputTokens: 5, outputTokens: 6 },
  ];
  const frames = [];
  const turn = createPiTurn({
    open: async () => 1,
    receive: async () => JSON.stringify(pending.shift()),
    send: async (_, data) => frames.push(JSON.parse(data)),
    stop() {},
  });
  for (const pi of [undefined, { turn, progress() {} }]) {
    const result = await toolChat(
      "fixture",
      "对话历史",
      steps,
      new AbortController().signal,
      async (_, req) => {
        const payload = JSON.parse(req.body);
        assert.deepEqual(payload.messages, [
          { role: "system", content: newChapterInstruction },
          { role: "user", content: brief },
        ]);
        assert.equal(payload.tools, undefined);
        return new Response(
          JSON.stringify({
            done: true,
            done_reason: "stop",
            message: { role: "assistant", content: "船抵达港口。" },
          }) + "\n",
        );
      },
      pi,
    );
    assert.equal(result.answer, "船抵达港口。");
  }
  assert.equal(frames[0].system, newChapterInstruction);
  assert.deepEqual(frames[0].tools, []);
});
