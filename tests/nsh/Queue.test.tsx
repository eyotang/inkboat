import { open, test, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1100, height: 950 };
const route = "POST http://127.0.0.1:11434/api/generate";
const start = "建立逐章队列 · 仅空白纯文本章";
test("逐章断点重开不重发，逐章采纳，正文变化保护", async () => {
  const app = await open("../../App.tsx", {
    ...opts,
    network: { [route]: { body: { done:true,response: "合成结果一" } } },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("新建章节");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.type("id:modelDraft", "不可发送");
  await app.press(start);
  expect(app.requests().length).toBe(0);
  await app.press("确认生成这一章");
  await app.waitFor("采纳至对应空章");
  const body = app.requests()[0].body ?? "";
  expect(body.includes("第1章") && !body.includes("不可发送")).toBe(true);
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    ...opts,
    storage: app.storage(),
    network: { [route]: { body: { done:true,response: "合成结果二" } } },
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.waitFor("合成结果一");
  expect(next.requests().length).toBe(0);
  await next.press("采纳至对应空章");
  await next.press("工具");
  expect(next.value("id:draft")).toBe("合成结果一");
  await next.press("第2章");
  await next.press("工具");
  await next.type("id:localModel", "fixture");
  await next.press("确认生成这一章");
  await next.waitFor("采纳至对应空章");
  await next.press("工具");
  await next.type("id:draft", "保留原文");
  await next.press("工具");
  expect(next.shows("采纳至对应空章")).toBe(false);
  await next.press("跳过当前断点");
  await next.press("工具");
  expect(next.value("id:draft")).toBe("保留原文");
  expect(next.requests().length).toBe(1);
});
test("断流后保留待办，重开手动重试", async () => {
  const app = await open("../../App.tsx", {
    ...opts,
    network: { [route]: { error: "offline" } },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.press(start);
  await app.press("确认生成这一章");
  await app.waitFor("生成失败，检查模型后可从断点重试");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    ...opts,
    storage: app.storage(),
    network: { [route]: { body: { done:true,response: "重试结果" } } },
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.type("id:localModel", "fixture");
  expect(next.requests().length).toBe(0);
  await next.press("确认生成这一章");
  await next.waitFor("重试结果");
  await next.press("采纳至对应空章");
  await next.press("工具");
  expect(next.value("id:draft")).toBe("重试结果");
});
