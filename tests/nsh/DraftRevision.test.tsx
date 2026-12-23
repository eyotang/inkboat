import { open, test, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";

const opts = {
  platform: "macos" as const,
  width: 1040,
  height: 720,
  clock: {},
};
const path = "POST http://127.0.0.1:11434/api/chat";
const call = (name: string, args: object = {}) => ({
  done: true,
  done_reason: "stop",
  eval_count: 3,
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
const answer = (content: string) => ({
  done: true,
  done_reason: "stop",
  eval_count: 5,
  message: { role: "assistant", content },
});
const prepare = call("prepare_writing", { target: "new_chapter" });
const title = "第五章　海上归来";
const content = "清晨，海鸥从桅杆上飞起。";
const commit = (volumeId = "1") =>
  call("save_new_chapter_draft", { volumeId, title, content });
const input = "请把以下定稿作为本书新章候选。" + content;
async function start(
  data: ReturnType<typeof initial>,
  replies: object[],
  question = input,
) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [path]: () => ({ body: replies.shift() }) },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", question);
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  return a;
}
type A = Awaited<ReturnType<typeof start>>;
const state = (a: A) => JSON.parse(a.storage()["library.v1"]);
async function saved(a: A) {
  await a.waitFor("新章候选已保存，尚未写入正式章节");
  await a.waitFor("id:newChapterCandidate");
  await a.wait(430);
  return state(a).books[0];
}
async function simple() {
  const a = await start(initial(), [prepare, commit()]);
  await a.waitFor("本书工具 · 准备写作");
  await a.press("确认回传本次结果");
  await saved(a);
  return a;
}
async function reopen(a: A) {
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.waitFor("id:newChapterCandidate");
  return b;
}

test("切卷追加、手动改候选、重开对照上版和采用", async () => {
  const l = initial(),
    owner = l.books[0];
  owner.volumeNames = ["甲卷", "乙卷"];
  owner.chapters = [
    { ...chapter(1), volume: "甲卷", body: "原章甲" },
    { ...chapter(2), volume: "乙卷", body: "原章乙" },
  ];
  const a = await start(l, [
    call("prepare_writing", { volumeId: "1" }),
    commit(),
  ]);
  await a.waitFor("本书工具 · 准备写作");
  await a.press("确认回传本次结果");
  await saved(a);
  await a.press("采用新章候选");
  await a.press("编辑候选正文");
  expect(a.shows("确认采用新章")).toBe(false);
  await a.type("id:candidateBody", "作者改过的正文。");
  await a.press("保存候选修改");
  await a.waitFor("对照上版候选");
  await a.press("对照上版候选");
  expect(a.shows(content)).toBe(true);
  await a.wait(500);
  const first = state(a).books[0];
  expect(first.runs.length).toBe(1);
  expect(first.runs[0].turn.draftEdit.revision).toBe(1);
  expect(first.chapters.length).toBe(2);
  const b = await reopen(a);
  await b.press("请助手修改候选");
  expect(b.requests().length).toBe(0);
  await b.press("采用新章候选");
  await b.press("确认采用新章");
  await b.wait(500);
  const next = state(b).books[0];
  expect(next.chapters.length).toBe(3);
  expect(next.chapters[0].body).toBe("原章甲");
  expect(next.chapters[1].body).toBe(first.runs[0].output);
  expect(next.chapters[2].body).toBe("原章乙");
});
test("模型修改候选先预览，只送单稿，接受后替换为新稿", async () => {
  const a = await simple(),
    d = state(a),
    prev = d.books[0].runs[0];
  const draftId = "draft-1-" + prev.time + "-new";
  const b = await start(
    d,
    [
      call("read_book", { view: "drafts" }),
      call("write_prose", { draftId, revision: 0, mode: "revise" }),
      answer("修改后的海鸥。"),
    ],
    "请将候选改成夜景",
  );
  await b.waitFor("本书工具 · 候选状态");
  await b.press("确认回传本次结果");
  await b.waitFor("本书工具 · 修改候选");
  expect(b.requests().length).toBe(2);
  expect(b.requests()[1].body!.includes(content)).toBe(false);
  await b.press("确认生成候选修改");
  await b.waitFor("候选已换成新稿，标题和正式正文未改变");
  expect(b.requests()[2].body!.includes(content)).toBe(true);
  await b.wait(450);
  const now = state(b).books[0];
  expect(now.runs.length).toBe(1);
  expect(now.runs[0].output).toBe("修改后的海鸥。");
  expect(now.runs[0].turn.draftEdit.previous).toBe(content);
  expect(now.chapters[0].body).toBe("");
});
test("作者原样定稿换稿", async () => {
  const a = await simple(),
    d = state(a);
  const draftId = "draft-1-" + d.books[0].runs[0].time + "-new";
  const b = await start(
    d,
    [call("save_draft", { draftId, revision: 0, content: "作者替换的段落。" })],
    "请将候选" + draftId + "原样换成作者替换的段落。",
  );
  await b.waitFor("候选已换成新稿，标题和正式正文未改变");
  await b.wait(450);
  const now = state(b).books[0];
  expect(now.runs.length).toBe(1);
  expect(now.runs[0].output).toBe("作者替换的段落。");
  expect(now.runs[0].turn.newChapter.verbatim).toBe(true);
  const c = await reopen(b);
  expect(c.shows("对照上版候选")).toBe(true);
});
test("未采用新章候选可指定第二处重复原文，正式章与第一处不变", async () => {
  const a = await simple(),
    d = state(a),
    prev = d.books[0].runs[0],
    draftId = "draft-1-" + prev.time + "-new";
  prev.output = content.repeat(2);
  prev.turn.newChapter.verbatim = false;
  const b = await start(
    d,
    [
      call("read_book", { view: "drafts" }),
      call("write_prose", { draftId, revision: 0, selection: "海鸥" }),
      answer("白鹭"),
    ],
    "只改候选里的第二只海鸥",
  );
  await b.waitFor("本书工具 · 候选状态");
  await b.press("确认回传本次结果");
  await b.waitFor("候选里有多处相同文字，要改哪一处？");
  await b.press("id:passage-2");
  await b.press("确认位置");
  await b.waitFor("确认生成选段改稿");
  expect(b.requests().length).toBe(2);
  await b.press("确认生成选段改稿");
  await b.waitFor("候选已换成新稿，标题和正式正文未改变");
  await b.wait(490);
  const saved = state(b).books[0];
  expect(saved.runs[0].output).toBe(content + content.replace("海鸥", "白鹭"));
  expect(saved.runs[0].turn.draftEdit.previous).toBe(content.repeat(2));
  expect(saved.chapters[0].body).toBe("");
});
