import { open, test, expect } from "nsh/test";
const options = { width: 1216, height: 780, platform: "macos" as const };
const endpoint = "POST https://api.deepseek.com/chat/completions";
const network = {
  [endpoint]: {
    body: {
      choices: [
        { message: { content: "远端合成答复" }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 7, completion_tokens: 3 },
    },
  },
};

test("云端连接逐次确认，不持久化会话密钥，撤回后无网络请求", async () => {
  const a = await open("./App.tsx", { ...options, network });
  await a.waitFor("尚未写入");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.press("云端供应商");
  await a.type("id:remoteModel", "fixture");
  await a.press("测试云端连接");
  await a.waitFor("核对云端请求 · DeepSeek");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(0);
  await a.press("测试云端连接");
  await a.waitFor("核对云端请求 · DeepSeek");
  await a.type("id:remoteKey", "simulated-test-value");
  await a.press("本次运行记住密钥 · 关");
  await a.press("确认发送这一次");
  await a.waitFor("已连接 · [远程:deepseek] fixture");
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.requests()[0].body!).model).toBe("fixture");
  expect(JSON.stringify(a.storage()).includes("simulated-test-value")).toBe(
    false,
  );
  await a.press("选为当前模型");
  await a.press("记住此模型");
  await a.waitFor("已在此设备记住模型名");
  const cold = await open("./App.tsx", {
    ...options,
    network,
    storage: a.storage(),
  });
  await cold.waitFor("尚未写入");
  await cold.press("继续写作");
  await cold.press("工具");
  await cold.type("id:modelDraft", "合成的远端指令");
  await cold.press("自定义");
  await cold.waitFor("核对云端请求 · DeepSeek");
  expect(cold.value("id:remoteKey")).toBe("");
  expect(cold.requests().length).toBe(0);
  await cold.type("id:remoteKey", "new-simulated-key");
  await cold.press("确认发送这一次");
  await cold.waitFor("远端合成答复");
  expect(cold.requests().length).toBe(1);
  expect(cold.requests()[0].body!.includes("合成的远端指令")).toBe(true);
  expect(JSON.stringify(cold.storage()).includes("new-simulated-key")).toBe(
    false,
  );
});
