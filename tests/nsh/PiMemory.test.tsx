import { test, open, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { applyMemory, memoryChange } from "../../src/core/agentMemory";
const id = "00000000-0000-4000-8000-000000000001";
function fixture(withFacts = false) {
  const lib = initial(),
    b = lib.books[0];
  b.name = "灯塔";
  b.agentContext.记忆 = "旧的手填记忆";
  lib.books.push({ ...book(2), name: "灯塔", localBookId: 2 });
  const other = lib.books[1];
  if (withFacts) {
    applyMemory(
      lib,
      b,
      memoryChange(lib, b, { scope: "book", content: "船长没有上岸" }, false),
      () => id,
    );
    applyMemory(
      lib,
      other,
      memoryChange(
        lib,
        other,
        { scope: "book", content: "不发送异书资料" },
        false,
      ),
      () => "00000000-0000-4000-8000-000000000002",
    );
  }
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const options = {
  width: 1170,
  height: 750,
  platform: "macos" as const,
  storage: fixture(),
};
const field = "id:piMemoryContent";
test("记忆页手动录入、筛选、修订、取消和确认删除，各书同名也隔离", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("记忆");
  await a.press("新增记忆");
  await a.type(field, "海风");
  await a.press("保存");
  await a.waitFor("手动编辑");
  await a.press("海风");
  await a.type(field, "轻拂");
  await a.press("保存");
  await a.waitFor("海风轻拂");
  await a.type("id:piMemoryQuery", "山");
  await a.waitFor("没有符合条件的记忆。");
  await a.clear("id:piMemoryQuery");
  await a.waitFor("海风轻拂");
  await a.press("作品事实");
  expect(a.shows("海风轻拂")).toBe(false);
  await a.press("id:agent-inspector >> 灯塔 #1");
  await a.press("灯塔 #2");
  await a.press("新增记忆");
  await a.type(field, "第二本的灯油");
  await a.press("保存");
  await a.wait(550);
  const data = JSON.parse(a.storage()["library.v1"]);
  expect(data.index).toBe(0);
  expect(data.books[1].memories[0].content).toBe("第二本的灯油");
  expect(data.books[0].agentContext.记忆).toBe("旧的手填记忆");
  expect(data.authorMemories[0].revision).toBe(2);
  const b = await open("../../App.tsx", {
    ...options,
    width: 756,
    storage: a.storage(),
  });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.press("展开对话列表");
  await b.press("记忆");
  await b.press("海风轻拂");
  await b.press("删除");
  await b.press("取消");
  await b.press("海风轻拂");
  await b.press("删除");
  await b.press("确认删除");
  await b.wait(550);
  expect(JSON.parse(b.storage()["library.v1"]).authorMemories.length).toBe(0);
  expect(a.requests().length + b.requests().length).toBe(0);
});
function call(name: string, args: object) {
  return {
    message: {
      role: "assistant",
      content: "",
      tool_calls: [{ function: { name, arguments: args } }],
    },
    done: true,
    done_reason: "stop",
    eval_count: 2,
  };
}
const native = "POST http://127.0.0.1:11434/api/chat";
async function setup(replies: any[]) {
  const a = await open("../../App.tsx", {
    ...options,
    width: 756,
    storage: fixture(true),
    network: { [native]: () => ({ body: replies.shift() }) },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fixture");
  await a.press("书架");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "请按要求整理记忆");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  return a;
}
test("模型提议新增，在本机确认并单独核对回传，取消无写入", async () => {
  const request = call("remember_memory", {
    scope: "book",
    content: "书船到岸",
    afterChapterId: "1",
  });
  const a = await setup([
    request,
    request,
    {
      done: true,
      done_reason: "stop",
      message: { role: "assistant", content: "已完成" },
    },
  ]);
  await a.waitFor("记住这条内容？");
  expect(a.shows("确认回传本次结果")).toBe(false);
  await a.press("取消");
  await a.waitFor("确认回传本次结果");
  await a.press("取消工具对话");
  await a.wait(380);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].memories.length).toBe(
    1,
  );
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("记住这条内容？");
  await a.press("记住");
  await a.waitFor("确认回传本次结果");
  await a.wait(420);
  const book = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(book.memories[0].content).toBe("书船到岸");
  expect(book.memories[0].source).toBe("confirmed");
  expect(book.memories[0].afterChapterKey).toBe(book.chapters[0].memoryKey);
  expect(a.requests().length).toBe(2);
  await a.press("确认回传本次结果");
  await a.waitFor("已完成");
  expect(a.requests().length).toBe(3);
});
test("只读取当前作品，忘记前后明确确认，不回传已删除内容", async () => {
  const a = await setup([
    call("read_memory", { query: "船" }),
    call("forget_memory", { id }),
  ]);
  await a.waitFor("本书工具 · 读取记忆");
  expect(a.requests()[0].body!.includes("船长没有上岸")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("忘记这条记忆？");
  expect(a.requests()[1].body!.includes("船长没有上岸")).toBe(true);
  expect(a.requests()[1].body!.includes("不发送异书资料")).toBe(false);
  await a.press("忘记");
  await a.waitFor("已忘记这条记忆，本轮已结束，未回传旧内容");
  await a.wait(420);
  const books = JSON.parse(a.storage()["library.v1"]).books;
  expect(books[0].memories.length).toBe(0);
  expect(books[0].runs.length).toBe(0);
  expect(books[1].memories.length).toBe(1);
  expect(a.requests().length).toBe(2);
});
test("对话更正必须依据同一轮已读修订，确认后不再发送旧结果", async () => {
  const update = call("remember_memory", {
    id,
    scope: "book",
    content: "船长在岸上",
  });
  const a = await setup([update, call("read_memory", {}), update]);
  await a.waitFor("请先重新读取要修改的记忆");
  expect(a.shows("记住这条内容？")).toBe(false);
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 读取记忆");
  await a.press("确认回传本次结果");
  await a.waitFor("记住这条内容？");
  await a.waitFor("船长在岸上");
  await a.press("记住");
  await a.waitFor("已保存记忆，本轮已结束，未回传旧内容");
  await a.wait(420);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.memories[0].content).toBe("船长在岸上");
  expect(b.memories[0].revision).toBe(2);
  expect(b.memories[0].source).toBe("confirmed");
  expect(b.memories.length).toBe(1);
  expect(b.runs.length).toBe(0);
  expect(a.requests().length).toBe(3);
});
test("本机定时整理补查和核对，关闭重启保留，AI 整理只进入待确认请求",async()=>{
  const data=JSON.parse(fixture(true)["library.v1"]);
  const row=data.books[0].memories[0];
  data.books[0].memories.push({...row,id:"00000000-0000-4000-8000-000000000003"});
  data.memoryReview={hours:1,checked:1,issues:[]};
  const raw=JSON.stringify(data);
  const a=await open("../../App.tsx",{...options,storage:{"library.v1":raw,"library.v1.backup":raw,"model.local.scene.writer":"fixture","model.local.scene.chat":"fixture"}});
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("记忆");
  await a.press("作品事实");
  await a.waitFor("核对这条");
  await a.press("核对这条");
  await a.waitFor("取消");
  await a.press("取消");
  await a.press("关闭定时");
  await a.wait(500);
  const saved=JSON.parse(a.storage()["library.v1"]);
  expect(saved.memoryReview.hours).toBe(0);
  expect(saved.memoryReview.issues.length).toBe(1);
  expect(saved.books[0].memories.length).toBe(2);
  await a.press("AI 辅助整理");
  await a.waitFor("确认请求工具对话");
  expect(a.requests().length).toBe(0);
  expect(a.texts().join("").includes("不发送异书资料")).toBe(false);
  const b=await open("../../App.tsx",{...options,storage:a.storage()});
  await b.waitFor("已保存");
  await b.press("Agent 写作");await b.press("记忆");
  expect(b.accessibility("id:schedule-0")?.selected).toBe(true);
});

test("重复的另一条已删除，旧定时报告不再把仅剩一条标为重复", async () => {
  const data = JSON.parse(fixture(true)["library.v1"]);
  data.memoryReview = { hours: 0, checked: 1,
    issues: [{ book: 1, id, revision: 1, reason: "重复" }] };
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", { ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw }, network: {} });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("记忆");
  await a.press("作品事实");
  await a.waitFor("船长没有上岸");
  expect(a.shows("核对这条")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("开着应用跨过小时边界，自动整理落盘但不改写事实、不联网", async () => {
  const data = JSON.parse(fixture(true)["library.v1"]);
  data.books[0].memories.push({ ...data.books[0].memories[0],
    id: "00000000-0000-4000-8000-000000000003" });
  const now = new Date("2026-01-19T13:00:00Z");
  data.memoryReview = { hours: 1, checked: now.getTime() - 3550000, issues: [] };
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", { ...options, clock:{time:now},
    storage: { "library.v1": raw, "library.v1.backup": raw }, network: {} });
  await a.waitFor("已保存");
  expect(JSON.parse(a.storage()["library.v1"]).memoryReview.issues.length).toBe(0);
  await a.clock!.fastForward(61000);
  await a.wait(500);
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.memoryReview.issues.length).toBe(1);
  expect(saved.memoryReview.checked >= now.getTime() + 50000).toBe(true);
  expect(saved.books[0].memories).toEqual(data.books[0].memories);
  expect(a.requests().length).toBe(0);
});
