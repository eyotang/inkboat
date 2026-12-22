import { open, test, expect } from "nsh/test";

const options = { width: 1216, height: 780, platform: "macos" as const };
const endpoint = "https://api.anthropic.com/v1/messages";
const route = "POST " + endpoint;
const model = "claude-simulation";
const code = "[远程:claude] " + model;
const key = "fixture-key-never-persist";
const answer = {
  type: "message",
  role: "assistant",
  stop_reason: "end_turn",
  content: [{ type: "text", text: "合成的回答" }],
  usage: { input_tokens: 5, output_tokens: 3 },
};
function preview(app: Awaited<ReturnType<typeof open>>) {
  const text = app.texts().find((s) => s.includes('"max_tokens"'));
  expect(!!text).toBe(true);
  return JSON.stringify(JSON.parse(text!));
}

test("Claude 连接预览与发送内容一致，撤回不发，重启只保留模型名", async () => {
  const network = { [route]: { body: answer } };
  const a = await open("./App.tsx", { ...options, network });
  await a.waitFor("尚未写入");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.press("云端供应商");
  await a.press("Claude");
  await a.waitFor("text:" + endpoint);
  await a.type("id:remoteModel", model);
  await a.press("测试云端连接");
  await a.waitFor("核对云端请求 · Claude");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(0);
  await a.press("测试云端连接");
  await a.waitFor("核对云端请求 · Claude");
  const approved = preview(a);
  expect(JSON.parse(approved).max_tokens).toBe(16384);
  await a.type("id:remoteKey", key);
  await a.press("本次运行记住密钥 · 关");
  await a.press("确认发送这一次");
  await a.waitFor("已连接 · " + code);
  expect(a.requests().length).toBe(1);
  const req = a.requests()[0];
  expect(req.url).toBe(endpoint);
  expect(req.body).toBe(approved);
  expect(req.headers["x-api-key"]).toBe(key);
  expect(req.headers["anthropic-version"]).toBe("2023-06-01");
  await a.press("选为当前模型");
  await a.press("记住此模型");
  await a.waitFor("已在此设备记住模型名");
  expect(JSON.stringify(a.storage()).includes(key)).toBe(false);
  const cold = await open("./App.tsx", {
    ...options,
    network,
    storage: a.storage(),
  });
  await cold.waitFor("尚未写入");
  await cold.press("继续写作");
  await cold.press("工具");
  await cold.type("id:modelDraft", "本地模拟指令");
  await cold.press("自定义");
  await cold.waitFor("核对云端请求 · Claude");
  expect(cold.value("id:remoteKey")).toBe("");
  expect(cold.requests().length).toBe(0);
  await cold.press("取消请求");
});

test("Claude Agent 逐次确认工具调用回传，沿用会话密钥也需预览", async () => {
  const replies = [
    {
      ...answer,
      stop_reason: "tool_use",
      content: [
        {
          type: "tool_use",
          id: "toolu_demo",
          name: "list_chapters",
          input: {},
        },
      ],
    },
    answer,
  ];
  const a = await open("./App.tsx", {
    ...options,
    storage: { "model.local.remembered": code },
    network: { [route]: () => ({ body: replies.shift() }) },
  });
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "查询本书目录");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("核对云端请求 · Claude");
  expect(a.requests().length).toBe(0);
  const first = preview(a);
  expect(first.includes('"input_schema"')).toBe(true);
  await a.type("id:remoteKey", key);
  await a.press("本次运行记住密钥 · 关");
  await a.press("确认发送这一次");
  await a.waitFor("本书工具 · 章节目录");
  expect(a.requests()[0].body).toBe(first);
  await a.press("确认回传本次结果");
  await a.waitFor("核对云端请求 · Claude");
  expect(a.requests().length).toBe(1);
  const second = preview(a);
  expect(second.includes('"tool_use_id":"toolu_demo"')).toBe(true);
  expect(second.includes(key)).toBe(false);
  expect(a.value("id:remoteKey")).toBe("");
  await a.press("确认发送这一次");
  await a.waitFor("合成的回答");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body).toBe(second);
  expect(a.requests()[1].headers["x-api-key"]).toBe(key);
  expect(JSON.stringify(a.storage()).includes(key)).toBe(false);
});

test("Claude 流式续写缺失结束事件时保留原稿，重试后 Tab 才采纳", async () => {
  let n = 0;
  function event(type: string, values: object = {}) {
    return (
      "event: " +
      type +
      "\ndata: " +
      JSON.stringify({ type, ...values }) +
      "\n\n"
    );
  }
  const stream =
    event("message_start", {
      message: { ...answer, content: [], stop_reason: null },
    }) +
    event("content_block_start", {
      index: 0,
      content_block: { type: "text", text: "" },
    }) +
    event("content_block_delta", {
      index: 0,
      delta: { type: "text_delta", text: "潮落。" },
    }) +
    event("content_block_stop", { index: 0 }) +
    event("message_delta", {
      delta: { stop_reason: "end_turn" },
      usage: { output_tokens: 4 },
    });
  const a = await open("./App.tsx", {
    ...options,
    storage: { "model.local.remembered": code },
    network: {
      [route]: () => ({
        headers: { "content-type": "text/event-stream" },
        body: stream + (n++ ? event("message_stop") : ""),
      }),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "合成原文");
  await a.keyboard.press("mod+shift+/");
  for (let i = 0; i < 2; i++) {
    await a.press("生成流式续写");
    await a.waitFor("核对云端请求 · Claude");
    expect(a.requests().length).toBe(i);
    const approved = preview(a);
    expect(JSON.parse(approved).stream).toBe(true);
    await a.type("id:remoteKey", key);
    await a.press("确认发送这一次");
    await a.waitFor(i ? "Tab 采纳续写" : "续写未完成，正文未更改");
    expect(a.requests()[i].body).toBe(approved);
    expect(a.value("id:draft")).toBe("合成原文");
    expect(a.shows("Tab 采纳续写")).toBe(i === 1);
  }
  await a.keyboard.press("tab");
  await a.waitFor("已保存");
  expect(a.value("id:draft")).toBe("合成原文潮落。");
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.runs.length).toBe(1);
  expect(b.runs[0].outputTokens).toBe(4);
  expect(JSON.stringify(a.storage()).includes(key)).toBe(false);
});
