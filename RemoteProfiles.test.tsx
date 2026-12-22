import { open, expect, test } from "nsh/test";
const source = "model.local.profiles.v1";
const endpoint = "https://api.deepseek.com/chat/completions";
const temporary = "synthetic-temporary",
  remembered = "synthetic-window";
const modelResponse = {
  choices: [
    {
      message: { content: temporary + " " + remembered },
      finish_reason: "stop",
    },
  ],
  usage: { prompt_tokens: 17, completion_tokens: 4 },
};
const network = {
  ["POST " + endpoint]: { body: modelResponse },
  "GET https://api.deepseek.com/models": {
    body: {
      data: [
        { id: "sample" },
        { id: temporary },
        { id: "sample" },
        { id: "remote-alias", remote_host: "injected" },
      ],
    },
  },
  "GET https://api.openai.com/v1/models": {
    body: { data: [{ id: "image-only" }, { id: temporary }] },
  },
};
async function start(storage: Record<string, string> = {}) {
  const a = await open("./tests/ModelTransportHarness.tsx", {
    width: 1050,
    height: 780,
    platform: "macos",
    network,
    storage,
  });
  await a.waitUntil(() => a.texts().some((t) => /^列表 \d+$/.test(t)));
  return a;
}
type App = Awaited<ReturnType<typeof start>>;
function privateData(a: App) {
  for (const key of [temporary, remembered]) {
    expect(JSON.stringify(a.storage()).includes(key)).toBe(false);
    expect(a.texts().some((t) => t.includes(key))).toBe(false);
    expect(a.requests().some((r) => r.body?.includes(key))).toBe(false);
  }
}
test("未保存的云端配置可测试，核对前取消及中断均不联网，密钥回显不进入卡片或记录", async () => {
  const a = await start();
  await a.press("记住");
  await a.waitFor("记住 1");
  await a.press("临时测试");
  await a.waitFor("核对云端请求 · DeepSeek");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("测试已取消");
  await a.press("临时测试");
  await a.waitFor("核对云端请求 · DeepSeek");
  await a.press("id:abort-probe");
  await a.waitFor("测试停止");
  expect(a.requests().length).toBe(0);
  await a.press("临时测试");
  await a.waitFor("核对云端请求 · DeepSeek");
  const preview = a.texts().find((t) => t.includes('"messages"'))!;
  expect(JSON.parse(preview).messages[0].content.includes("连接测试")).toBe(
    true,
  );
  expect(a.value("id:remoteKey")).toBe("");
  await a.press("确认发送这一次");
  await a.waitUntil(() =>
    a
      .texts()
      .some(
        (t) => t.includes('"inputTokens":17') && t.includes('"outputTokens":4'),
      ),
  );
  expect(a.requests().length).toBe(1);
  const request = a.requests()[0];
  expect(request.headers.authorization ?? request.headers.Authorization).toBe(
    "Bearer " + temporary,
  );
  expect(request.body).toBe(JSON.stringify(JSON.parse(preview)));
  expect(JSON.parse(request.body!).thinking.type).toBe("disabled");
  expect(a.storage()[source]).toBe(undefined);
  privateData(a);
  await a.press("测试");
  await a.waitFor("核对云端请求 · DeepSeek");
  expect(a.requests().length).toBe(1);
  await a.press("确认发送这一次");
  await a.waitUntil(() => a.requests().length === 2);
  expect(
    a.requests()[1].headers.authorization ??
      a.requests()[1].headers.Authorization,
  ).toBe("Bearer " + remembered);
  await a.press("忘记");
  await a.waitFor("记住 0");
  privateData(a);
});
test("模型列表不带任何稿件，图片与文字均逐次核对，临时密钥不保留", async () => {
  const a = await start();
  await a.press("文字列表");
  await a.waitFor("核对云端请求 · DeepSeek");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("列表取消或失败");
  await a.press("文字列表");
  await a.waitFor("text:https://api.deepseek.com/models");
  await a.press("确认发送这一次");
  await a.waitFor("列表 sample");
  await a.press("图片列表");
  await a.waitFor("text:https://api.openai.com/v1/models");
  expect(a.requests().length).toBe(1);
  await a.press("确认发送这一次");
  await a.waitFor("列表 image-only");
  expect(a.requests().length).toBe(2);
  for (const r of a.requests()) {
    expect(r.method).toBe("GET");
    expect(r.body || "").toBe("");
    expect(r.headers.authorization ?? r.headers.Authorization).toBe(
      "Bearer " + temporary,
    );
  }
  await a.waitFor("记住 0");
  privateData(a);
});
test("远程配置保存重开与刷新不联网，读取失败锁定保留原项，禁用后真实调用也被拦截", async () => {
  const a = await start();
  await a.press("新增");
  await a.waitFor("模型已保存");
  await a.press("记住");
  const raw = a.storage()[source];
  expect(JSON.parse(raw)[0].code).toBe("[远程:deepseek] sample");
  await a.press("读取失败");
  await a.waitFor("已锁定");
  await a.waitFor("列表 1");
  await a.press("删除");
  expect(a.storage()[source]).toBe(raw);
  await a.press("重新读取");
  await a.waitFor("模型列表已刷新");
  await a.waitFor("可修改");
  await a.press("切换状态");
  await a.waitFor("模型已保存");
  expect(JSON.parse(a.storage()[source])[0].enabled).toBe(false);
  expect(a.requests().length).toBe(0);
  const b = await start(a.storage());
  await b.waitFor("记住 0");
  await b.waitFor("列表 1");
  await b.press("测试");
  await b.waitFor("请先启用模型");
  await b.press("执行");
  await b.waitFor("任务拒绝");
  expect(b.requests().length).toBe(0);
  await b.press("切换状态");
  await b.waitFor("模型已保存");
  await b.press("执行");
  await b.waitFor("核对云端请求 · DeepSeek");
  expect(b.requests().length).toBe(0);
  await b.type("id:remoteKey", remembered);
  await b.press("确认发送这一次");
  await b.waitFor("任务完成");
  const params = JSON.parse(b.requests()[0].body!);
  expect(params.temperature).toBe(0);
  expect(params.top_k).toBe(12);
  expect(params.max_tokens).toBe(1024);
  expect(params.thinking.type).toBe("disabled");
  expect(
    b.requests()[0].headers.authorization ??
      b.requests()[0].headers.Authorization,
  ).toBe("Bearer " + remembered);
  await b.press("删除");
  await b.waitFor("列表 0");
  expect(b.storage()[source]).toBe("[]");
  privateData(a);
});
