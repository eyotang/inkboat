import { test, open, expect } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { studyPlan } from "../../src/core/report";
import { studyHash } from "../../src/exchange/breakdown";
const chat = "POST http://127.0.0.1:11434/api/chat",
  generate = "POST http://127.0.0.1:11434/api/generate";
const text = "第一章 旧港\n巷尾的渔火。\n第二章 归来\n暮色里，最后一艘船抵达。";
const call = (name: string, args: object) => ({
  done: true,
  done_reason: "stop",
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
async function start(storage?: Record<string, string>) {
  const raw = JSON.stringify(initial()),
    replies: object[] = [];
  const outputs = [
    JSON.stringify({ summary: "钟声点明归期", score: 4 }),
    JSON.stringify({
      editorNotes: "以钟声收尾",
      pacingCurve: [{ chapterNo: 2, score: 4 }],
    }),
  ];
  const a = await open("../../App.tsx", {
    width: 1320,
    height: 910,
    platform: "macos",
    storage: storage ?? { "library.v1": raw, "library.v1.backup": raw },
    network: {
      [chat]: () => ({ body: replies.shift() }),
      [generate]: () => ({ body: { done: true, response: outputs.shift() } }),
    },
  });
  await a.waitFor("已保存");
  if (!storage) {
    await a.press("模型管理");
    await a.press("id:models-more");
    await a.type("id:localModel", "fixture");
    await a.press("书架");
  }
  await a.press("Agent 写作");
  await a.waitFor("添加参考书附件");
  async function register(body = text, name = "潮声.txt") {
    a.onPick(() => [{ name, data: new TextEncoder().encode(body) }]);
    await a.press("添加参考书附件");
    await a.waitFor("登记至本会话");
    await a.press("登记至本会话");
    await a.waitFor("确认发送后将保存到拆书工作台");
  }
  return { a, replies, register };
}
async function analyze(
  a: Awaited<ReturnType<typeof start>>["a"],
  replies: object[],
  automatic: boolean,
) {
  const db = () => decode(a.storage()["library.v1"]);
  expect(db().books.length).toBe(1);
  const key = db().books[0].attachmentScopes![0].key;
  const attachmentId = JSON.parse(a.storage()["pi.attachments.v1." + key])
    .files[0].id;
  replies.push(
    call("read_breakdown", { attachmentId }),
    call("run_breakdown", { attachmentId, chapterIds: ["2"] }),
    { done: true, message: { role: "assistant", content: "任务回到会话。" } },
  );
  await a.press("预览本书工具对话");
  expect(db().books.length).toBe(1);
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 读取拆书资料");
  if (automatic) expect(db().books[1].name).toBe("潮声");
  else expect(db().books.length).toBe(1);
  expect(db().index).toBe(0);
  await a.press("确认回传本次结果");
  await a.waitFor("确认拆书范围");
  expect(a.requests().some((r) => r.body!.includes("暮色里"))).toBe(false);
  await a.press("开始拆书");
  await a.waitFor("已完成 · 1 / 1 章");
  await a.waitFor("任务回到会话。");
  await a.press("查看任务");
  return db;
}
test("重开后旧附件仅在任务页手动保存时带入已有分析和范围报告", async () => {
  const first = await start();
  await first.register();
  const { a, replies } = await start(first.a.storage());
  await a.waitFor("会话附件 · 1");
  await a.press("会话附件 · 1");
  await a.press("引用此附件");
  await a.press("会话附件 · 1");
  await a.clear("id:studioQuestion");
  await a.type("id:studioQuestion", "只拆第二章");
  await a.type("id:agentModel", "fixture");
  const db = await analyze(a, replies, false);
  expect(db().books.length).toBe(1);
  await a.press("保存到拆书工作台");
  await a.waitFor("已保存到拆书工作台");
  await a.wait(480);
  expect(db().index).toBe(0);
  expect(studyPlan(db().books[1], studyHash).workbenchReview?.editorNotes).toBe(
    "以钟声收尾",
  );
});
test("新附件先登记，确认工具对话时加入工作台，按章同步结果、范围报告和重开状态", async () => {
  const { a, replies, register } = await start();
  await register();
  const db = await analyze(a, replies, true);
  await a.waitFor("已保存到拆书工作台");
  await a.wait(480);
  const project = db().books[1],
    plan = studyPlan(project, studyHash);
  expect(plan.covered.join()).toBe("2");
  expect(plan.workbenchReview?.editorNotes).toBe("以钟声收尾");
  expect(plan.review).toBe(undefined);
  expect(a.requests().some((r) => r.body!.includes("巷尾的渔火"))).toBe(false);
  const { a: b } = await start(a.storage());
  await b.waitFor("会话附件 · 1");
  await b.press("会话附件 · 1");
  await b.waitFor("已保存到拆书工作台");
  expect(b.requests().length).toBe(0);
});
test("手动保存不发送附件，重名异稿独立，同文改名复用", async () => {
  const { a, register } = await start();
  await register();
  await a.press("会话附件 · 1");
  await a.press("保存到拆书工作台");
  await a.waitFor("已保存到拆书工作台");
  await a.wait(350);
  expect(a.enabled("已保存到拆书工作台")).toBe(false);
  await register(text, "已改名.txt");
  await a.press("会话附件 · 2");
  await a.press("保存到拆书工作台");
  await a.waitUntil(
    () => a.texts().filter((t) => t === "已保存到拆书工作台").length === 2,
  );
  await a.wait(320);
  expect(decode(a.storage()["library.v1"]).books.length).toBe(2);
  await register(text + "\n另一条航线。");
  await a.press("会话附件 · 3");
  await a.press("保存到拆书工作台");
  await a.waitUntil(
    () => a.texts().filter((t) => t === "已保存到拆书工作台").length === 3,
  );
  await a.wait(380);
  const books = decode(a.storage()["library.v1"]).books;
  expect(books.length).toBe(3);
  expect(books[2].chapters[1].body.includes("另一条航线")).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("工作台保留原项目和新分章版本，删除会话附件不会删除工作台", async () => {
  const { a, register } = await start();
  await register("第一章 旧港\n1. 晨雾\n潮声。\n2. 归来\n木桨。");
  await a.press("会话附件 · 1");
  await a.press("保存到拆书工作台");
  await a.waitFor("已保存到拆书工作台");
  await a.press("核对目录");
  await a.press("数字序号");
  await a.press("确认重新识别目录");
  await a.waitUntil(() => decode(a.storage()["library.v1"]).books.length === 3);
  await a.waitFor("已保存到拆书工作台");
  await a.press("删除附件");
  await a.press("确认删除附件");
  await a.wait(460);
  const d = decode(a.storage()["library.v1"]);
  expect(d.books[0].attachmentScopes?.length ?? 0).toBe(0);
  expect(d.books[1].chapters.length).toBe(1);
  expect(d.books[2].chapters.length).toBe(2);
  expect(d.books[2].chapters[1].title).toBe("2. 归来");
  expect(a.requests().length).toBe(0);
});
