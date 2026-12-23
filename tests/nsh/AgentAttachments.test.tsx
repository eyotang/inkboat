import { test, expect, open } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import type { AttachmentRecord } from "../../src/core/attachments";
const text =
  "第一章 港口\n从未授权的前言\n1. 白昼\n第一段不可回传\n暮色落下。\n2. 深夜\n第二章专属标记";
const filename = "合成资料.txt";
const question = "请检查这本书的目录，并和我确认拆书范围。";
const call = (name: string, args: object) => ({
  done: true,
  done_reason: "stop",
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
const answer = {
  done: true,
  done_reason: "stop",
  message: { role: "assistant", content: "已核对指定片段" },
};
const endpoint = "POST http://127.0.0.1:11434/api/chat";
function seed() {
  const raw = JSON.stringify(initial());
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function page(storage: Record<string, string> = seed(), width = 1050) {
  const replies: object[] = [];
  const a = await open("../../App.tsx", {
    platform: "macos",
    clock: {},
    width,
    height: 730,
    storage,
    network: { [endpoint]: () => ({ body: replies.shift() }) },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.waitFor("添加参考书附件");
  const pick = async (body = text) => {
    a.onPick(() => [{ name: filename, data: new TextEncoder().encode(body) }]);
    await a.press("添加参考书附件");
    await a.waitFor("登记至本会话");
  };
  const post = async () => {
    await a.clear("id:studioQuestion");
    await a.type("id:studioQuestion", question);
    await a.type("id:agentModel", "fixture");
    await a.press("预览本书工具对话");
    await a.press("确认请求工具对话");
  };
  return { a, replies, pick, post };
}
type App = Awaited<ReturnType<typeof page>>["a"];
const stored = (a: App, n = 0): AttachmentRecord => {
  const data = a.storage();
  const scope = decode(data["library.v1"]).books[0].attachmentScopes![n];
  return JSON.parse(data["pi.attachments.v1." + scope.key]).files[0];
};
async function register() {
  const setup = await page();
  await setup.pick();
  const { a } = setup;
  expect(decode(a.storage()["library.v1"]).books[0].attachmentScopes).toBe(
    undefined,
  );
  await a.press("登记至本会话");
  await a.waitFor("会话附件 · 1");
  expect(a.requests().length).toBe(0);
  expect(a.storage()["library.v1"].includes("前言")).toBe(false);
  return { ...setup, id: stored(a).id };
}

test("作者先核对再登记，取消和重启不误写正文。手动重分章与删除需确认", async () => {
  const { a, pick } = await page(seed(), 556);
  await pick();
  await a.press("数字序号");
  expect(a.texts().join("").includes("1. 白昼")).toBe(true);
  await a.press("移除待登记附件");
  expect(a.shows("登记至本会话")).toBe(false);
  expect(
    Object.keys(a.storage()).some((k) => k.startsWith("pi.attachments.")),
  ).toBe(false);
  await pick();
  await a.press("登记至本会话");
  await a.waitFor("会话附件 · 1");
  const { a: b } = await page(a.storage());
  await b.waitFor("会话附件 · 1");
  await b.press("会话附件 · 1");
  await b.press("核对目录");
  await b.press("数字序号");
  await b.press("保留原目录");
  expect(stored(b).revision).toBe(1);
  await b.press("数字序号");
  await b.press("确认重新识别目录");
  await b.waitFor("数字序号 · 第 2 版");
  expect(stored(b).revision).toBe(2);
  expect(stored(b).text).toBe(text);
  await b.press("删除附件");
  await b.press("保留附件");
  expect(stored(b).revision).toBe(2);
  await b.press("删除附件");
  await b.press("确认删除附件");
  await b.wait(510);
  expect(b.shows("会话附件 · 1")).toBe(false);
  expect(
    Object.values(b.storage()).some((v) => v.includes("从未授权的前言")),
  ).toBe(false);
  expect(b.requests().length).toBe(0);
});
test("旧会话附件重开后主动引用，查询目录、授权重分章和选读均逐次核对", async () => {
  const first = await register();
  const { a, post, replies } = await page(first.a.storage());
  const attachmentId = first.id;
  replies.push(
    call("read_breakdown", { attachmentId }),
    call("reparse_book_attachment", { attachmentId, headingStyle: "numbered" }),
    call("read_breakdown", {
      attachmentId,
      chapterId: "1",
      includeSource: true,
      paragraphFrom: 2,
    }),
    answer,
  );
  await a.waitFor("会话附件 · 1");
  await a.press("会话附件 · 1");
  await a.press("引用此附件");
  await a.press("会话附件 · 1");
  await post();
  await a.waitFor("本书工具 · 读取拆书资料");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes(attachmentId)).toBe(true);
  expect(a.requests()[0].body!.includes("第一章 港口")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("确认重新识别目录");
  expect(a.requests().length).toBe(2);
  expect(stored(a).revision).toBe(1);
  await a.press("确认重新识别目录");
  await a.waitFor("已重新识别目录，确认后只回传目录结果");
  expect(stored(a).revision).toBe(2);
  expect(a.requests().length).toBe(2);
  await a.press("确认回传本次结果");
  await a.waitFor("确认回传本次结果");
  expect(a.requests().length).toBe(3);
  expect(a.requests()[2].body!.includes("2. 深夜")).toBe(true);
  expect(a.requests().some((r) => r.body!.includes("暮色落下"))).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("已核对指定片段");
  expect(a.requests().length).toBe(4);
  expect(a.requests()[3].body!.includes("暮色落下")).toBe(true);
  expect(
    a
      .requests()
      .some((r) =>
        /从未授权的前言|第一段不可回传|第二章专属标记/.test(r.body!),
      ),
  ).toBe(false);
  await a.wait(500);
  expect(a.storage()["library.v1"].includes("暮色落下")).toBe(false);
});
test("拒绝工具重识别或取消原文回传时，原件和会话历史保持不变", async () => {
  const { a, id, replies, post } = await register();
  replies.push(
    call("reparse_book_attachment", {
      attachmentId: id,
      headingStyle: "numbered",
    }),
    call("read_breakdown", {
      attachmentId: id,
      chapterNo: 1,
      includeSource: true,
    }),
  );
  await post();
  await a.waitFor("确认重新识别目录");
  await a.press("保留原目录");
  expect(stored(a).revision).toBe(1);
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("确认回传本次结果");
  expect(a.texts().join("").includes("从未授权的前言")).toBe(true);
  await a.press("取消工具对话");
  expect(a.requests().length).toBe(2);
  expect(a.requests().some((r) => r.body!.includes("从未授权的前言"))).toBe(
    false,
  );
  expect(decode(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
test("两个未发送会话的同名附件独立，另一边的附件编号不可用", async () => {
  const { a, id, replies, post, pick } = await register();
  await a.press("新对话");
  await pick("第一章 凌晨\n同名文件的新内容");
  await a.press("登记至本会话");
  await a.waitFor("会话附件 · 1");
  await a.wait(500);
  const other = stored(a, 1);
  expect(other.id === id).toBe(false);
  expect(other.filename).toBe(filename);
  expect(other.text.includes("同名文件")).toBe(true);
  replies.push(
    call("read_breakdown", {
      attachmentId: id,
      chapterNo: 1,
      includeSource: true,
    }),
  );
  await post();
  await a.waitFor("工具对话未完成，未写入历史");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes(id)).toBe(false);
  expect(a.shows("确认回传本次结果")).toBe(false);
  await a.press("会话附件 · 1");
  await a.press("继续未发送的会话 · 1");
  await a.press("会话附件 · 1");
  await a.press("核对目录");
  expect(a.texts().join("").includes("第一章 港口")).toBe(true);
  expect(a.texts().join("").includes("第一章 凌晨")).toBe(false);
});
test("彻底删除回收站会话后重启，同号会话不会获得原文或附件引用", async () => {
  const { a, id } = await register();
  const storage = a.storage();
  const data = decode(storage["library.v1"]);
  data.books[0].runs.push({
    task: "写作对话",
    turn: { thread: "1", question: "书稿", removed: true },
    time: 71,
    inputTokens: 1,
    outputTokens: 1,
    applied: false,
    model: "fixture",
    output: "回复",
  });
  storage["library.v1"] = storage["library.v1.backup"] = JSON.stringify(data);
  const { a: b } = await page(storage);
  expect(b.shows("会话附件 · 1")).toBe(false);
  await b.press("回收站");
  await b.press("管理回收站");
  await b.press("彻底删除 · 书稿");
  await b.press("确认彻底删除");
  await b.waitFor("已彻底删除所选对话");
  expect(
    Object.values(b.storage()).some((v) => v.includes("从未授权的前言")),
  ).toBe(false);
  const saved = decode(b.storage()["library.v1"]);
  expect(saved.books[0].attachmentScopes?.length ?? 0).toBe(0);
  const { a: c, replies, post } = await page(b.storage());
  expect(c.shows("会话附件 · 1")).toBe(false);
  replies.push(
    call("read_breakdown", {
      attachmentId: id,
      chapterNo: 1,
      includeSource: true,
    }),
  );
  await post();
  await c.waitFor("工具对话未完成，未写入历史");
  expect(c.requests().length).toBe(1);
  expect(c.requests()[0].body!.includes(id)).toBe(false);
});
