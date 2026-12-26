import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validModel,
  readProfiles,
  profileError,
  modelProbe,
  codeOnly,
  canonicalModel,
  interfaceLabel,
} from "../src/core/modelProfiles.ts";
import {
  providerDefaults,
  thinkingSupport,
  providers,
  remoteCode,
  providerUrl,
  DeclinedRequest,
} from "../src/core/providers.ts";
import { generation, root } from "../src/services/compatible.ts";
import { listTextModels } from "../src/services/textModels.ts";
import { inference } from "../src/services/transport.ts";
import { runLocal } from "../src/services/workflow.ts";
import { toolChat } from "../src/services/toolChat.ts";
import { streamLocal } from "../src/services/stream.ts";
const model = "org/model-7b",
  key = "not-a-real-secret";
const signal = () => new AbortController().signal;
const provider = (id) => providers.find((p) => p.id === id);
const code = (id, name = model) => remoteCode(provider(id), name);
const row = (id, parameters = providerDefaults(id)) => ({
  code: code(id),
  name: "合成模型",
  parameters,
  wait: 120,
  enabled: true,
});
const answer = {
  choices: [{ finish_reason: "stop", message: { content: "观察海面" } }],
  usage: { prompt_tokens: 9, completion_tokens: 3 },
};
const stream = [
  'data: {"choices":[{"delta":{"content":"远洋"}}]}',
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
  "data: [DONE]",
  "",
].join("\n");

test("12 个云端预设和本机参数分别验证，保留开关、零值、空白和命名空间", () => {
  const list = providers.map((p) => row(p.id));
  assert.equal(list.length, 12);
  assert.equal(thinkingSupport("deepseek"), "both");
  assert.equal(thinkingSupport("local"), "off");
  assert.equal(thinkingSupport("claude"), "none");
  assert.deepEqual(providerDefaults("aliyun"), {
    context: 131072,
    output: 16384,
    think: false,
  });
  assert.deepEqual(providerDefaults("local"), {
    context: 32768,
    output: 16384,
    think: false,
  });
  for (const p of providers) {
    const c = remoteCode(p, model);
    assert(validModel(c));
    assert.equal(codeOnly(c), model);
    assert.equal(interfaceLabel(c), p.name);
    assert.equal(canonicalModel("  " + c + " "), c);
    assert.equal(profileError(row(p.id)), "");
  }
  const raw = JSON.stringify([
    ...list,
    { ...row("deepseek"), code: model, enabled: false },
    { ...row("deepseek"), code: "[v1] " + model },
  ]);
  assert.deepEqual(readProfiles(raw), JSON.parse(raw));
  for (const bad of [
    null,
    [],
    4,
    {},
    false,
    "[远程:openai]",
    "[远程:openai] x\ny",
    "[远程:openai] https://a.b",
    "[远程:openai]  a",
    "[远程:unknown] a",
  ]) {
    assert.ok(profileError({ ...list[0], code: bad }));
  }
  for (const p of [
    { temperature: 1.1 },
    { temperature: 1, topP: 0.4 },
    { extraParams: '{"seed":4}' },
  ])
    assert.ok(profileError(row("claude", p)));
  assert.equal(
    profileError(row("claude", { temperature: 0, extraParams: '{"top_k":4}' })),
    "",
  );
  assert.ok(profileError({ ...list[0], apiKey: key }));
});

test("额外参数只允许经过校验的值，禁止注入路由、凭据、令牌上限、工具、消息和嵌套载荷", () => {
  const bad = [
    "null",
    "[]",
    "true",
    "{",
    " ".repeat(4097),
    '{"__proto__":{}}',
    '{"seed":1,"seed":2}',
    '{"seed":"hidden","se\\u0065d":1}',
    ...[
      { url: "x" },
      { base_url: "x" },
      { headers: { Authorization: key } },
      { provider: { order: [] } },
      { apiKey: key },
      { model: "replacement" },
      { messages: [] },
      { tools: [] },
      { tool_choice: "none" },
      { stream: true },
      { system: "x" },
      { max_tokens: 256 },
      { temperature: 2.1 },
      { seed: "9" },
      { seed: -1 },
      { top_k: Infinity },
      { top_k: 1.2 },
      { frequency_penalty: 3 },
      { presence_penalty: -3 },
      { chat_template_kwargs: { enable_thinking: false, secret: key } },
      { reasoning: { enabled: 1 } },
      { reasoning_effort: "invalid" },
      { thinking: { type: "disabled", other: 0 } },
      { thinking_budget: 257 },
    ].map((x) => JSON.stringify(x)),
  ];
  for (const extraParams of bad) {
    const params = { extraParams, output: 256 };
    assert.ok(profileError(row("deepseek", params)), extraParams);
    assert.throws(() => generation("[v1] x", "问题", false, params));
    assert.throws(() =>
      inference(code("deepseek"), { ...params, authorize: async () => key }),
    );
  }
  const params = {
    temperature: 0,
    think: false,
    extraParams: '{"top_k":10,"seed":0,"repeat_penalty":1.1}',
  };
  const native = JSON.parse(generation("x", "问题", true, params).body);
  assert.deepEqual(native.options, {
    top_k: 10,
    seed: 0,
    temperature: 0,
    repeat_penalty: 1.1,
  });
  assert.equal(native.think, false);
  const extra = {
    seed: 0,
    frequency_penalty: -0.45,
    presence_penalty: 0,
    chat_template_kwargs: { enable_thinking: false },
  };
  const v1 = JSON.parse(
    generation("[v1] x", "问题", false, { extraParams: JSON.stringify(extra) })
      .body,
  );
  for (const k of Object.keys(extra)) assert.deepEqual(v1[k], extra[k]);
});
test("按各供应商转换思考开关、输出上限和温度，校对字节与实际发送一致", async () => {
  for (const p of providers)
    for (const stream of [false, true]) {
      const id = p.id,
        name = id === "openai" ? "gpt-5-fixture" : model,
        c = remoteCode(p, name);
      const params = {
        context: 32768,
        output: 4096,
        temperature: 0,
        think: id !== "gemini",
        extraParams: id === "claude" ? '{"top_k":8}' : '{"seed":7}',
      };
      let approved = "";
      const route = inference(
        c,
        {
          ...params,
          authorize: async (code, body) => {
            assert.equal(code, c);
            approved = body;
            return key;
          },
        },
        async (url, opts) => {
          assert.equal(url, providerUrl(p));
          assert.equal(opts.body, approved);
          assert.equal(opts.credentials, "omit");
          assert.equal(opts.redirect, "error");
          assert.ok(!approved.includes(key));
          const body = JSON.parse(approved);
          assert.equal(body.model, name);
          assert.equal(body.stream, stream);
          assert.equal(body.max_tokens, id === "openai" ? undefined : 4096);
          assert.equal(
            body.max_completion_tokens,
            id === "openai" ? 4096 : undefined,
          );
          assert.equal(body.temperature, id === "openai" ? undefined : 0);
          assert.equal(body.seed, id === "claude" ? undefined : 7);
          if (id === "claude") assert.equal(body.top_k, 8);
          if (["deepseek", "bigmodel", "volcengine"].includes(id))
            assert.deepEqual(body.thinking, { type: "enabled" });
          else assert.equal(body.thinking, undefined);
          if (id === "aliyun") assert.equal(body.enable_thinking, stream);
          if (id === "siliconflow") assert.equal(body.enable_thinking, true);
          if (id === "openrouter")
            assert.deepEqual(body.reasoning, { enabled: true });
          assert.equal(
            body.reasoning_effort,
            id === "gemini" ? "none" : undefined,
          );
          return Response.json(answer);
        },
      );
      const call = generation(route.model, "合成输入", stream, route.params);
      await route.post(call.url, call.body, signal());
      assert.ok(approved);
    }
});
test("拉取模型列表只发固定地址 GET，云端逐次授权，拒绝重定向、回显凭据、异常项及云端别名", async () => {
  for (const p of providers) {
    let sent = 0,
      asked = 0;
    for (const name of ["", model]) {
      const c = remoteCode(p, name);
      const list = await listTextModels(
        c,
        signal(),
        async (code, body, abort, kind) => {
          asked++;
          assert.equal(asked, sent + 1);
          assert.equal(code, c);
          assert.equal(kind, "models");
          assert.deepEqual(JSON.parse(body), { method: "GET" });
          return key;
        },
        async (url, opts) => {
          sent++;
          assert.equal(sent, asked);
          assert.equal(url, p.base + "/models");
          assert.equal(opts.body, undefined);
          assert.equal(opts.method, "GET");
          assert.equal(opts.redirect, "error");
          assert.equal(opts.credentials, "omit");
          if (p.id === "claude") {
            assert.equal(opts.headers["x-api-key"], key);
            assert.equal(opts.headers["anthropic-version"], "2023-06-01");
            assert.equal(opts.headers.Authorization, undefined);
          } else assert.equal(opts.headers.Authorization, "Bearer " + key);
          return Response.json({
            data: [
              { id: model },
              { id: "a" },
              { id: "a" },
              { id: key },
              { id: "test-" + key },
              { id: "broken\nline" },
              { id: "alias", remote_host: "x" },
              null,
              { id: "[v1] unsafe" },
              { id: "https://different" },
            ],
          });
        },
      );
      assert.deepEqual(list, ["a", model]);
    }
    assert.equal(sent, 2);
  }
  for (const c of ["", "[v1] ", "[v1] a", "native"]) {
    const compatible = c.startsWith("[v1]");
    const list = await listTextModels(
      c,
      signal(),
      async () => assert.fail(),
      async (url, opts) => {
        assert.equal(url, root + (compatible ? "/v1/models" : "/api/tags"));
        assert.deepEqual(opts.headers, {});
        const results = [
          { id: model, name: "本机" },
          { id: "abc-cloud", name: "abc-cloud" },
          { id: "remote", name: "remote", remote_model: true },
        ];
        return Response.json({ data: results, models: results });
      },
    );
    assert.deepEqual(list, [compatible ? model : "本机"]);
  }
});
test("读取列表前取消、未授权、错误响应与取消期间都不暴露密钥", async () => {
  let sent = 0;
  const forbidden = async () => {
    sent++;
    throw Error(key);
  };
  for (const raw of [
    "[远程:unknown] x",
    "[远程:deepseek] https://a.example",
    "https://a.example",
  ]) {
    await assert.rejects(listTextModels(raw, signal(), undefined, forbidden));
  }
  const c = code("deepseek");
  await assert.rejects(listTextModels(c, signal(), undefined, forbidden));
  await assert.rejects(
    listTextModels(
      c,
      signal(),
      async () => {
        throw new DeclinedRequest();
      },
      forbidden,
    ),
    DeclinedRequest,
  );
  const controller = new AbortController();
  await assert.rejects(
    listTextModels(
      c,
      controller.signal,
      async () => {
        controller.abort();
        return key;
      },
      forbidden,
    ),
  );
  assert.equal(sent, 0);
  await assert.rejects(
    listTextModels(c, signal(), async () => key, forbidden),
    (e) => e.message && !e.message.includes(key),
  );
  assert.equal(sent, 1);
});
test("上下文超限在预览之前拒绝，输出限制、采样及额外参数覆盖普通、流式、工具请求", async (t) => {
  let preview;
  const sent = [];
  const opts = {
    context: 131072,
    output: 3000,
    temperature: 0.25,
    think: false,
    topP: 0.8,
    extraParams: '{"chat_template_kwargs":{"enable_thinking":false},"seed":7}',
    authorize: async (_, body) => {
      preview = body;
      return key;
    },
  };
  t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.equal(init.body, preview);
    const body = JSON.parse(init.body);
    sent.push(body);
    return body.stream ? new Response(stream) : Response.json(answer);
  });
  const c = code("deepseek");
  await assert.rejects(
    runLocal(c, "长".repeat(4000), "自定义", {
      ...opts,
      context: 2048,
      output: 512,
    }),
    /上下文/,
  );
  assert.equal(preview, undefined);
  assert.equal(
    (await runLocal(c, modelProbe, "自定义", opts)).output,
    "观察海面",
  );
  assert.equal(
    (await streamLocal(c, "合成", () => {}, signal(), opts)).output,
    "远洋",
  );
  assert.equal(
    (await toolChat(c, "合成", [], signal(), opts)).answer,
    "观察海面",
  );
  assert.equal(sent.length, 3);
  for (const body of sent) {
    assert.equal(body.max_tokens, 3000);
    assert.equal(body.temperature, 0.25);
    assert.equal(body.top_p, 0.8);
    assert.equal(body.seed, 7);
    assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
    assert.deepEqual(body.thinking, { type: "disabled" });
  }
  assert.ok(sent[2].tools.length > 0);
  await runLocal(c, "短".repeat(400), "自定义", {
    ...opts,
    context: 2048,
    output: 2048,
  });
  assert.ok(sent.at(-1).max_tokens > 0 && sent.at(-1).max_tokens < 2048);
});
