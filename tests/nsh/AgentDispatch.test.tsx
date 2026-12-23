import { test, open, expect } from "nsh/test";
import { initial, decode } from "../../src/core/library";
const chat = "POST http://127.0.0.1:11434/api/chat";
const call = (name: string, args: object = {}) => ({
  done: true,
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
const reply = (content: string) => ({
  done: true,
  message: { role: "assistant", content },
});
const first = "雾从码头退去，最后一条船还在。";
const second = "她把缆绳解开了。";
const epilogue = "两章已经采用。下一步可以核对时间线。";
const directory = call("read_book", { view: "chapters" });
const empty = [
  directory,
  call("prepare_writing", { target: "chapter", chapterId: "1" }),
  call("write_prose", {
    chapterId: "1",
    plan: { summary: "旧港重逢", beats: ["靠岸"] },
  }),
  reply(first),
];
const append = [
  directory,
  call("prepare_writing", { target: "new_chapter", volumeId: "1" }),
  call("write_prose", {
    volumeId: "1",
    title: "第2章 解缆",
    plan: { summary: "从码头出发" },
  }),
  reply(second),
];
async function entry(replies: object[], body = "", goals = ["靠岸", "解缆"]) {
  const library = initial();
  library.books[0].name = "落潮以后";
  library.books[0].chapters[0].body = body;
  const raw = JSON.stringify(library);
  const queue = [
    directory,
    call("run_batch", {
      scope: "旧港篇",
      steps: goals.map((goal) => ({ goal })),
    }),
    ...replies,
  ];
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1216,
    height: 830,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [chat]: () => ({ body: queue.shift() }) },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "按旧港篇的目标连写");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 章节目录");
  await a.press("确认回传本次结果");
  await a.waitFor("按此计划批量写作");
  await a.press("按此计划批量写作");
  await a.waitFor("写作范围 · 旧港篇");
  await a.press("确认批量写作");
  return { a, queue };
}
type App = Awaited<ReturnType<typeof entry>>["a"];
async function saved(a: App) {
  await a.wait(510);
  return decode(a.storage()["library.v1"]!).books[0];
}
test("按目录填空章再续新章，采用后才推进，自动收尾恰好一次", async () => {
  const { a } = await entry([...empty, ...append, reply(epilogue)]);
  await a.waitFor("查看待采用候选");
  const pending = await saved(a);
  expect(a.requests().length).toBe(6);
  expect(pending.chapters[0].body).toBe("");
  expect(pending.agentBatches?.[0].waitingReason).toBe("review");
  expect(pending.runs[0].output).toBe(first);
  await a.press("查看待采用候选");
  await a.press("对照原文");
  await a.press("确认采用候选正文");
  await a.waitFor("新章候选已保存，尚未写入正式章节");
  const middle = await saved(a);
  expect(a.requests().length).toBe(10);
  expect(middle.chapters.length).toBe(1);
  expect(middle.chapters[0].body).toBe(first);
  expect(middle.agentBatches?.[0].steps[0].status).toBe("done");
  expect(middle.agentBatches?.[0].steps[1].status).toBe("review");
  await a.press("查看待采用候选");
  await a.press("采用新章候选");
  await a.press("确认采用新章");
  await a.waitFor(epilogue);
  const done = await saved(a);
  expect(done.chapters[1].body).toBe(second);
  expect(done.agentBatches?.[0].status).toBe("completed");
  expect(!!done.agentBatches?.[0].continuedAt).toBe(true);
  expect(a.requests().length).toBe(11);
  expect(done.runs.length).toBe(4);
  expect(a.requests()[10].body!.includes("已经完成，已采用 2 章")).toBe(true);
});
test("批量回合不允许写已有正文的章节，模型取消必须先由作者确认", async () => {
  const { a, queue } = await entry(empty.slice(0, 2), "既有正文");
  await a.waitFor("跳过本章");
  const prior = await saved(a);
  const t = prior.agentBatches![0];
  expect(t.waitingReason).toBe("no_draft");
  expect(a.requests().length).toBe(4);
  expect(prior.runs.length).toBe(1);
  expect(prior.chapters[0].body).toBe("既有正文");
  queue.push(call("control_task", { taskId: t.id, action: "cancel" }));
  await a.type("id:studioQuestion", "取消这次连写");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("取消批量写作");
  expect((await saved(a)).agentBatches![0].status).toBe("waiting");
  await a.press("取消批量写作");
  await a.waitFor("任务状态已记入本会话");
  expect((await saved(a)).agentBatches![0].status).toBe("cancelled");
  expect(a.requests().length).toBe(5);
});
test("完成时保留未发送的输入，手动收尾不能二次启动工具", async () => {
  const { a } = await entry(
    [
      ...empty,
      call("make_cover", { prompt: "blue", summary: "海岸" }),
      reply(epilogue),
    ],
    "",
    ["靠岸"],
  );
  await a.waitFor("查看待采用候选");
  await a.type("id:studioQuestion", "别发送这一行");
  await a.press("查看待采用候选");
  await a.press("对照原文");
  await a.press("确认采用候选正文");
  await a.waitFor("让 Agent 接着说");
  expect(a.value("id:studioQuestion")).toBe("别发送这一行");
  expect(a.requests().length).toBe(6);
  await a.clear("id:studioQuestion");
  await a.press("让 Agent 接着说");
  await a.waitFor("工具对话未完成，未写入历史");
  expect(a.requests().length).toBe(7);
  const interrupted = await saved(a);
  expect(!!interrupted.agentCovers).toBe(false);
  expect(!!interrupted.agentBatches![0].continuedAt).toBe(false);
  await a.press("让 Agent 接着说");
  await a.waitFor(epilogue);
  expect((await saved(a)).runs[0].output).toBe(epilogue);
  expect(a.requests().length).toBe(8);
  expect(a.requests().some((r) => r.body!.includes("别发送这一行"))).toBe(
    false,
  );
});
