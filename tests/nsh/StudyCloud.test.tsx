import { open, test, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";

const endpoint = "https://api.deepseek.com/chat/completions";
const first = "拆书 · 《潮声》 · 第1章 初见";
const second = "拆书 · 《潮声》 · 第2章 归来";
const other = "拆书 · 《星火》 · 第1章 初见";
const token = "fixture-key-once";
const key = "id:remoteKey";
const send = "确认发送这一次";
async function preview(a: Awaited<ReturnType<typeof open>>) {
  await a.press("查看完整请求");
  const text = a
    .texts()
    .find((t) => t.startsWith("{") && t.includes('"messages"'));
  await a.press("返回材料预览");
  return JSON.stringify(JSON.parse(text!));
}
async function start(historyOnly = false) {
  const d = initial();
  delete d.starterId;
  d.books = ["潮声", "星火"].map((name, i) => ({
    ...book(i + 1),
    name,
    localBookId: i + 1,
    studySource: true,
    chapters: ["初见", "归来"].map((title, j) => ({
      ...chapter(j + 1),
      title,
      body: name + title + "的正文",
    })),
  }));
  let calls = 0;
  const a = await open("../../App.tsx", {
    width: 1320,
    height: 875,
    platform: "macos",
    storage: { "library.v1": JSON.stringify(d) },
    network: {
      ["POST " + endpoint]: () => {
        const n = ++calls;
        const content = JSON.stringify({ summary: "章节卡结果" + n });
        const body = JSON.stringify({
          choices: [{ message: { content }, finish_reason: "stop" }],
          usage: { prompt_tokens: 12, completion_tokens: 4 },
        });
        return {
          body: body.slice(0, 2),
          parts: [{ body: body.slice(2), delay: n === 1 ? 1500 : 40 }],
        };
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "[远程:deepseek] sample");
  await a.press("id:studyBatch");
  await a.press("核对云端请求");
  await a.waitFor(first);
  expect(a.texts().some(t => t.includes("潮声初见的正文"))).toBe(true);
  expect(a.texts().some(t => t.includes('"messages"') || t.includes('"outline"'))).toBe(false);
  const body = await preview(a);
  expect(body.includes("潮声初见的正文")).toBe(true);
  expect(body.includes("studyReview")).toBe(false);
  expect(a.requests().length).toBe(0);
  await a.type(key, token);
  await a.press(send);
  await a.press("新建拆书");
  await a.press("拆书历史");
  if (historyOnly) return a;
  await a.press("继续拆书 · 星火");
  await a.type("id:studyModel", "[远程:deepseek] sample");
  await a.press("继续拆解");
  await a.press("核对云端请求");
  await a.waitFor(other);
  await a.type(key, "fixture-second-project");
  await a.waitFor("另有 1 条拆书请求待核对");
  expect(a.value(key)).toBe("fixture-second-project");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body).toBe(body);
  expect((await preview(a)).includes("星火初见的正文")).toBe(true);
  return a;
}
test("并行云端拆书逐章核对，拒绝当前书后另一书仍可发送，密钥不串用", async () => {
  const a = await start();
  await a.press("取消请求");
  await a.waitFor(second);
  const approved = await preview(a);
  expect(approved.includes("潮声归来的正文")).toBe(true);
  expect(approved.includes("星火初见的正文")).toBe(false);
  expect(a.value(key)).toBe("");
  expect(a.enabled(send)).toBe(false);
  expect(a.requests().length).toBe(1);
  await a.type(key, "fixture-second-chapter");
  await a.press(send);
  await a.waitUntil(() => a.requests().length === 2);
  await a.wait(400);
  expect(a.requests()[1].body).toBe(approved);
  expect(a.requests()[1].headers.authorization).toBe(
    "Bearer fixture-second-chapter",
  );
  const lib = JSON.parse(a.storage()["library.v1"]!);
  expect(lib.books[0].runs.length).toBe(2);
  expect(lib.books[1].runs.length).toBe(0);
  expect(lib.books[1].chapters[0].studyWork).toBe(undefined);
  expect(JSON.stringify(a.storage()).includes("fixture-second")).toBe(false);
});
test("记住密钥也须再次确认，拒绝排队请求不发送该章", async () => {
  const a = await start();
  const approved = await preview(a);
  await a.press("本次运行记住密钥 · 关");
  await a.press(send);
  await a.waitFor(second);
  await a.waitFor("本次运行记住密钥 · 开");
  expect(a.value(key)).toBe("");
  expect(a.enabled(send)).toBe(true);
  await a.wait(200);
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body).toBe(approved);
  await a.press("取消请求");
  await a.wait(300);
  expect(a.requests().length).toBe(2);
  const lib = JSON.parse(a.storage()["library.v1"]!);
  expect(lib.books[0].runs.length).toBe(1);
  expect(lib.books[0].chapters[1].studyWork).toBe(undefined);
  expect(lib.books[1].runs.length).toBe(1);
  expect(JSON.stringify(a.storage()).includes("fixture-second")).toBe(false);
});

test("后台拆书下一章核对时让出历史弹窗，取消后恢复搜索", async () => {
  const a = await start(true);
  await a.type("id:studySearch", "潮声");
  await a.waitFor("共 1 条记录");
  await a.waitFor(second);
  await a.setViewport(500, 475);
  await a.wait(150);
  expect(a.layout("取消请求")?.clipped).toBe(false);
  expect(a.layout(send)?.clipped).toBe(false);
  expect(a.layout(key)?.clipped).toBe(false);
  await a.press("取消请求");
  await a.waitFor("id:studySearch");
  expect(a.value("id:studySearch")).toBe("潮声");
  expect(a.requests().length).toBe(1);
});

async function reviews() {
  const a = await open("../StudyReviewHarness.tsx", {
    width: 1200,
    height: 880,
    platform: "macos",
    network: {},
  });
  await a.press("三项核对");
  await a.waitFor("测试书1");
  await a.waitFor("另有 2 条拆书请求待核对");
  return a;
}
test("排队期间取消中间项不打断首项，下一项按顺序显示", async () => {
  const a = await reviews();
  await a.press("终止第二项");
  await a.waitFor("另有 1 条拆书请求待核对");
  await a.waitFor("测试书1");
  await a.press("取消请求");
  await a.waitFor("测试书3");
  await a.press("取消请求");
  for (const n of [1, 2, 3]) await a.waitFor("测试书" + n + "已取消");
});
test("等待时改稿跳过过期核对，清空会话取消所有剩余授权", async () => {
  const a = await reviews();
  await a.press("修改第二本");
  await a.press("取消请求");
  await a.waitFor("测试书3");
  await a.press("清空会话");
  await a.waitFor("测试书2已取消");
  await a.waitFor("测试书3已取消");
  expect(a.shows(key)).toBe(false);
});
test("核对中改稿禁止发送，清空会话同时拒绝当前和队列", async () => {
  const a = await reviews();
  await a.press("取消请求");
  await a.waitFor("测试书2");
  await a.type(key, token);
  await a.press("修改第二本");
  await a.press(send);
  await a.waitFor("测试书3");
  await a.press("取消请求");
  await a.waitFor("测试书2已取消");
  const b = await reviews();
  await b.press("清空会话");
  for (const n of [1, 2, 3]) await b.waitFor("测试书" + n + "已取消");
  expect(b.shows(key)).toBe(false);
});
