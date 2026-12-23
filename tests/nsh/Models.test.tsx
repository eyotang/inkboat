import { open, test, expect } from "nsh/test";
test("读取本机模型不带正文、过滤云端条目、记住及清除默认项、选区带入对话不自动发送", async () => {
  const opts = { platform: "macos" as const, width: 1100, height: 900 };
  const app = await open("../../App.tsx", {
    ...opts,
    network: {
      "GET http://127.0.0.1:11434/api/tags": {
        body: {
          models: [
            { name: "fixture" },
            { name: "fixture" },
            { name: "xx-cloud" },
            { name: "remote", remote_host: "example" },
          ],
        },
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "合成稿");
  await app.keyboard.press("mod+shift+/");
  await app.press("带入模型草稿预览对话");
  expect(app.value("id:studioQuestion")).toBe("合成稿");
  expect(app.requests().length).toBe(0);
  await app.press("读取本机模型");
  await app.waitFor("fixture");
  expect(app.requests().length).toBe(1);
  expect(app.requests()[0].body || "").toBe("");
  expect(app.shows("remote") || app.shows("xx-cloud")).toBe(false);
  await app.press("fixture");
  await app.press("记住此模型");
  await app.waitFor("已在此设备记住模型名");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  expect(next.value("id:localModel")).toBe("fixture");
  expect(next.requests().length).toBe(0);
  await next.press("清除默认模型");
  await next.waitFor("已清除默认模型");
  expect(!!next.storage()["model.local.remembered"]).toBe(false);
});
test("本机兼容接口主动读取、选用、记住和恢复，无静默回退", async () => {
  const opts = { platform: "macos" as const, width: 1100, height: 900 };
  const a = await open("../../App.tsx", {
    ...opts,
    network: {
      "GET http://127.0.0.1:11434/v1/models": {
        body: {
          data: [
            { id: "合成模型" },
            { id: "cloud-only" },
            { id: "remote", remote_model: "any" },
          ],
        },
      },
      "POST http://127.0.0.1:11434/v1/chat/completions": {
        body: {
          choices: [
            { message: { content: "合成回答" }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 9, completion_tokens: 4 },
        },
      },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "未选正文");
  await a.press("工具");
  expect(a.requests().length).toBe(0);
  await a.press("读取本机兼容模型");
  await a.waitFor("[v1] 合成模型");
  expect(a.shows("[v1] cloud-only")).toBe(false);
  expect(a.shows("[v1] remote")).toBe(false);
  await a.press("[v1] 合成模型");
  await a.press("记住此模型");
  await a.waitFor("已在此设备记住模型名");
  await a.press("拆解与写作对话");
  await a.type("id:studioQuestion", "合成问题");
  await a.press("预览对话输入");
  expect(a.requests().length).toBe(1);
  await a.press("确认本机生成");
  await a.waitFor("合成回答");
  await a.waitFor("已保存");
  const body = JSON.parse(a.requests()[1].body!);
  expect(body.model).toBe("合成模型");
  expect(body.messages[0].content.includes("合成问题")).toBe(true);
  expect(body.messages[0].content.includes("未选正文")).toBe(false);
  const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  await cold.press("工具");
  expect(cold.value("id:localModel")).toBe("[v1] 合成模型");
  expect(cold.requests().length).toBe(0);
});
