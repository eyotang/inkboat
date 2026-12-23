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
const generated = call("write_prose", {
  volumeId: "2",
  title,
  plan: "章末停在码头。",
  quotes: ["保留旧灯塔"],
});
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

test("作者原样定稿先只存候选，重开确认后填入空白首章，重复打开不能再次采用", async () => {
  const a = await simple();
  const old = state(a).books[0];
  expect(old.runs[0].turn.newChapter.verbatim).toBe(true);
  expect(old.runs[0].turn.newChapter.placement).toBe("fill");
  expect(old.chapters[0].body).toBe("");
  const b = await reopen(a);
  expect(b.shows("留作灵感卡")).toBe(false);
  expect(b.shows("确认采用新章")).toBe(false);
  await b.press("采用新章候选");
  await b.press("取消采用");
  expect(state(b).books[0].chapters[0].body).toBe("");
  await b.press("采用新章候选");
  await b.press("确认采用新章");
  await b.waitFor("已采用新章");
  await b.wait(430);
  const adopted = state(b).books[0];
  expect(adopted.chapters.length).toBe(1);
  expect(adopted.chapters[0].body).toBe(content);
  expect(adopted.chapters[0].title).toBe(title);
  expect(adopted.chapters[0].aiDays).toEqual({});
  expect(adopted.runs[0].applied).toBe(true);
  const c = await reopen(b);
  expect(c.shows("已采用新章")).toBe(true);
  expect(c.shows("采用新章候选")).toBe(false);
  expect(c.requests().length).toBe(0);
});

test("新章单独生成，前文只带本卷末两章与核准资料，采用后追加末卷且保留原稿", async () => {
  const l = initial(),
    owner = l.books[0];
  owner.volumeNames = ["旧卷", "末卷"];
  owner.chapters = [
    "异卷不可回传",
    "同卷更早章节",
    "上一章港口",
    "旧灯塔还在。",
  ].map((body, i) => ({
    ...chapter(i + 1),
    body,
    volume: i ? "末卷" : "旧卷",
  }));
  owner.cards.push(
    { kind: "角色", title: "值班人", content: "名字小夏", removed: false },
    { kind: "角色", title: "废稿", content: "删除资料不可见", removed: true },
    {
      kind: "角色",
      title: "导入",
      content: "待核实资料不可见",
      removed: false,
      referenceId: 5,
    },
  );
  l.books.push({ ...book(2), localBookId: 2 });
  l.books[1].chapters[0].body = "其他作品不可见";
  const a = await start(
    l,
    [call("prepare_writing",{target:"new_chapter",volumeId:"2"}), generated, answer(content)],
    "请写下一章，保留旧灯塔",
  );
  await a.waitFor("本书工具 · 准备写作");
  expect(a.requests()[0].body!.includes("上一章港口")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 生成新章候选");
  expect(a.requests().length).toBe(2);
  await a.press("确认生成新章候选");
  const pending = await saved(a);
  expect(pending.chapters.length).toBe(4);
  expect(pending.runs[0].turn.newChapter.placement).toBe("append");
  const body = JSON.parse(a.requests()[2].body!);
  expect(body.messages.length).toBe(2);
  expect(body.tools).toBe(undefined);
  expect(body.messages[0].content.includes("新正文")).toBe(true);
  const submitted = body.messages[1].content;
  for (const text of [
    "上一章港口",
    "旧灯塔还在。",
    "名字小夏",
    "章末停在码头。",
  ])
    expect(submitted.includes(text)).toBe(true);
  for (const text of [
    "异卷不可回传",
    "同卷更早章节",
    "删除资料不可见",
    "待核实资料不可见",
    "其他作品不可见",
  ])
    expect(submitted.includes(text)).toBe(false);
  const b = await reopen(a);
  await b.press("采用新章候选");
  await b.press("确认采用新章");
  await b.wait(430);
  const next = state(b).books[0];
  expect(next.chapters.slice(0, 4)).toEqual(pending.chapters);
  expect(next.chapters[4].volume).toBe("末卷");
  expect(next.chapters[4].body).toBe(content);
  expect(Object.keys(next.chapters[4].aiDays).length).toBe(1);
  expect(next.index).toBe(4);
  expect(state(b).books[1].chapters[0].body).toBe("其他作品不可见");
});

test("候选后作者自行写入首章，重开后只能放弃，旧文与章节数不变", async () => {
  const a = await simple();
  await a.press("返回工作台");
  await a.press("继续写作");
  await a.press("工具");
  expect(a.texts().some((t) => t.startsWith("写作对话 · fixture"))).toBe(false);
  expect(a.shows("追加本章")).toBe(false);
  await a.press("返回正文");
  await a.type("id:draft", "作者已写好的开头。");
  await a.waitFor("已保存");
  const b = await reopen(a);
  expect(b.shows("采用新章候选")).toBe(false);
  await b.press("放弃新章候选");
  await b.waitFor("已放弃新章候选");
  await b.wait(430);
  const c = await reopen(b);
  const owner = state(c).books[0];
  expect(owner.runs[0].turn.newChapter.declined).toBe(true);
  expect(owner.runs[0].applied).toBe(false);
  expect(owner.chapters.length).toBe(1);
  expect(owner.chapters[0].body).toBe("作者已写好的开头。");
  expect(c.shows("采用新章候选")).toBe(false);
});
for (const [name, replies] of [
  ["未准备直接提交", [commit()]],
  ["模型冒充作者定稿", [prepare, commit()]],
  ["卷号不一致", [prepare, generated]],
] as const)
  test("新章拒绝" + name, async () => {
    const a = await start(initial(), [...replies], "请写下一章，保留旧灯塔");
    if (replies.length === 2) {
      await a.waitFor("本书工具 · 准备写作");
      await a.press("确认回传本次结果");
    }
    await a.waitFor("工具对话未完成，未写入历史");
    expect(state(a).books[0].runs.length).toBe(0);
    expect(state(a).books[0].chapters[0].body).toBe("");
  });
