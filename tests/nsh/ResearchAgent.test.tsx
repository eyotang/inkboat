import { test, open, expect } from "nsh/test";
import { book, chapter, initial, decode } from "../../src/core/library";

const chat = "POST http://127.0.0.1:11434/api/chat";
const generate = "POST http://127.0.0.1:11434/api/generate";
const source = { projectId: "2" };
const request = (name: string, args: object) => ({
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
  done: true,
  done_reason: "stop",
});
const catalog = request("read_breakdown", source);
const launch = request("run_breakdown", { ...source, chapterIds: ["2"] });
const card = JSON.stringify({ summary: "伏笔藏在钟声里", score: 4 });
const report = JSON.stringify({
  editorNotes: "钟声前后呼应",
  pacingCurve: [{ chapterNo: 2, score: 4 }],
});
function fixture() {
  const lib = initial(),
    b = book(2);
  lib.books[0].chapters[0].body = "不发送的草稿";
  b.localBookId = 2;
  b.name = "旧港";
  b.studySource = true;
  b.chapters = [
    { ...chapter(1), title: "上岸", body: "未选择的海风" },
    { ...chapter(2), title: "归来", body: "钟声响起，船队归来。" },
  ];
  lib.books.push(b);
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function openAgent(
  chatReplies: object[],
  answers: string[] = [],
  storage: Record<string, string> = fixture(),
) {
  const a = await open("../../App.tsx", {
    width: 950,
    height: 720,
    platform: "macos",
    storage,
    network: {
      [chat]: () => ({ body: chatReplies.shift() }),
      [generate]: () => ({
        body: { done: true, response: answers.shift() ?? "unexpected" },
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fixture");
  await a.press("书架");
  await a.press("Agent 写作");
  return a;
}
type App = Awaited<ReturnType<typeof openAgent>>;
async function ask(a: App, question: string) {
  await a.type("id:studioQuestion", question);
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
}
async function review(a: App) {
  await ask(a, "只拆解旧港第二章");
  await a.waitFor("本书工具 · 读取拆书资料");
  await a.press("确认回传本次结果");
  await a.waitFor("确认拆书范围");
  expect(a.requests().length).toBe(2);
  expect(a.requests().some((r) => r.body!.includes("船队归来"))).toBe(false);
}
test("先读目录再拆第二章，审批前不发原文，只有第二章进入分析和范围报告，重开可查", async () => {
  const note = "范围报告已完成，可以查看第二章的伏笔。";
  const a = await openAgent(
    [
      catalog,
      launch,
      { done: true, message: { role: "assistant", content: note } },
    ],
    [card, report],
  );
  await review(a);
  await a.press("开始拆书");
  await a.waitFor("已完成 · 1 / 1 章");
  await a.waitFor(note);
  expect(a.requests().length).toBe(5);
  expect(a.requests()[4].body!.includes("拆书报告已生成")).toBe(true);
  expect(a.requests()[4].body!.includes("钟声响起，船队归来")).toBe(false);
  expect(a.requests()[2].body!.includes("船队归来")).toBe(true);
  expect(
    a.requests().some((r) => /不发送的草稿|未选择的海风/.test(r.body!)),
  ).toBe(false);
  await a.press("查看任务");
  await a.waitFor("收起任务");
  expect(a.texts().join("").includes("钟声前后呼应")).toBe(true);
  await a.wait(450);
  const data = decode(a.storage()["library.v1"]!);
  const task = data.books[0].researchTasks![0];
  expect(task.status).toBe("completed");
  expect(!!task.continuedAt).toBe(true);
  expect(data.books[0].runs[0].output).toBe(note);
  expect(task.chapters[0].number).toBe(2);
  expect(data.books[1].runs.filter((r) => r.task === "拆解").length).toBe(1);
  expect(data.books[1].runs.some((r) => r.task === "全书报告")).toBe(false);
  const b = await openAgent(
    [request("read_breakdown", { taskId: task.id, chapterNo: 2 })],
    [],
    a.storage(),
  );
  await b.waitFor("已完成 · 1 / 1 章");
  await ask(b, "查上次分析");
  await b.waitFor("本书工具 · 读取拆书资料");
  expect(b.texts().join("").includes("伏笔藏在钟声里")).toBe(true);
  await b.press("取消工具对话");
  await b.press("新对话");
  expect(b.shows("查看任务")).toBe(false);
});
test("拒绝拆书及越过目录的请求都不产生任务", async () => {
  const a = await openAgent([catalog, launch, launch]);
  await review(a);
  await a.press("取消工具对话");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("请先读取对应的参考书目录，再确认章节范围");
  expect(a.requests().length).toBe(3);
  expect(!!decode(a.storage()["library.v1"]!).books[0].researchTasks).toBe(
    false,
  );
});
test("本机模型异常后重开，控制任务需作者核对，取消保留原稿", async () => {
  const a = await openAgent([catalog, launch]);
  await review(a);
  await a.press("开始拆书");
  await a.waitFor("继续任务");
  await a.wait(470);
  const task = decode(a.storage()["library.v1"]!).books[0].researchTasks![0];
  const b = await openAgent(
    [request("control_task", { taskId: task.id, action: "cancel" })],
    [],
    a.storage(),
  );
  await ask(b, "取消拆书");
  await b.waitFor("确认取消任务");
  expect(
    decode(b.storage()["library.v1"]!).books[0].researchTasks![0].status,
  ).toBe("failed");
  await b.press("确认取消任务");
  await b.waitFor("已取消，已完成结果保留 · 0 / 1 章");
  await b.wait(450);
  const result = decode(b.storage()["library.v1"]!);
  expect(result.books[0].researchTasks![0].status).toBe("cancelled");
  expect(result.books[0].chapters[0].body).toBe("不发送的草稿");
  expect(b.requests().length).toBe(1);
});

test("Agent 拆书在核对后按用户指定指令和零温度生成选中章与报告", async () => {
  const lib = decode(fixture()["library.v1"]);
  lib.promptEdits = {
    "breakdown.system": {
      text: "以灯塔为线索 {{JSON形状}} {{补充要求}}",
      temperature: 0,
    },
    "breakdown.chapterTask": { text: "提取转折及其伏笔" },
    "breakdown.reportTask": { text: "梳理情节回声" },
  };
  const raw = JSON.stringify(lib);
  const a = await openAgent(
    [
      catalog,
      launch,
      { done: true, message: { role: "assistant", content: "审阅完毕" } },
    ],
    [card, report],
    { "library.v1": raw, "library.v1.backup": raw },
  );
  await review(a);
  await a.press("开始拆书");
  await a.waitFor("已完成 · 1 / 1 章");
  const rows = a
    .requests()
    .slice(2, 4)
    .map((req) => JSON.parse(req.body!));
  expect(rows.length).toBe(2);
  for (const row of rows) {
    expect(row.options.temperature).toBe(0);
    expect(row.prompt.includes("以灯塔为线索")).toBe(true);
    expect(/不发送的草稿|未选择的海风|\{\{JSON形状/.test(row.prompt)).toBe(
      false,
    );
  }
  expect(rows[0].prompt.includes("提取转折及其伏笔")).toBe(true);
  expect(rows[1].prompt.includes("梳理情节回声")).toBe(true);
  expect(rows[1].prompt.includes("船队归来")).toBe(false);
});
