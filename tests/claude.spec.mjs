import { maxToolSteps } from "../src/core/agentLimits.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  claudeBody,
  claudeReply,
  claudeEventReader,
} from "../src/services/claude.ts";
import { inference } from "../src/services/transport.ts";
import { runLocal } from "../src/services/workflow.ts";
import { streamLocal } from "../src/services/stream.ts";
import { toolChat } from "../src/services/toolChat.ts";
import { linkTurn, piFile, piResume } from "../src/core/piHistory.ts";
import { IncompleteReply } from "../src/core/writing.ts";
import { root } from "../src/services/compatible.ts";

const model = "claude-simulation";
const code = "[远程:claude] " + model;
const endpoint = "https://api.anthropic.com/v1/messages";
const signal = new AbortController().signal;
const route = root + "/v1/chat/completions";
const secret = "not-a-live-key";
const usage = {
  input_tokens: 27,
  output_tokens: 5,
  cache_creation_input_tokens: 11,
  cache_read_input_tokens: 3,
};
const first = {
  type: "message",
  id: "msg_fixture",
  role: "assistant",
  content: [],
  stop_reason: null,
  usage: { input_tokens: 12, output_tokens: 1 },
};
const answer = {
  ...first,
  stop_reason: "end_turn",
  content: [
    { type: "text", text: "江岸" },
    { type: "thinking", thinking: "隐藏文本" },
    { type: "text", text: "灯火。" },
  ],
  usage,
};
const call = {
  type: "tool_use",
  name: "read_book",
  input: { view: "chapters" },
  id: "toolu_fixture",
};
const use = { ...answer, stop_reason: "tool_use", content: [call] };

// Install a fetch stub before invoking any service. Approvals and the raw
// bytes of the following requests are matched directly, including tool data.
function transport(t, replies) {
  const approved = [],
    sent = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, endpoint);
    assert.equal(opts.method, "POST");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.headers.Authorization, undefined);
    assert.equal(opts.headers["x-api-key"], secret);
    assert.equal(opts.body, approved[sent.length]);
    sent.push(JSON.parse(opts.body));
    const reply = replies.shift();
    assert.ok(reply);
    return reply instanceof Response ? reply : Response.json(reply);
  });
  return {
    sent,
    approve: {
      authorize: async (key, body) => {
        assert.equal(key, code);
        assert.equal(body.includes(secret), false);
        approved.push(body);
        return secret;
      },
    },
  };
}

test("Claude 普通生成核对原生载荷、输出限制及累计用量，剔除思考块", async (t) => {
  const { sent, approve } = transport(t, [answer, answer]);
  const run = await runLocal(code, "虚构的句子", "润色", approve);
  assert.equal(sent[0].model, model);
  assert.equal(sent[0].stream, false);
  assert.equal(sent[0].max_tokens, 16384);
  assert.equal(sent[0].messages[0].role, "user");
  assert.ok(sent[0].messages[0].content.includes("虚构的句子"));
  assert.equal(run.output, "江岸灯火。");
  assert.equal(run.inputTokens, 41);
  assert.equal(run.outputTokens, 5);
  await runLocal(code, "示例", "自定义", {
    ...approve,
    output: 2048,
    temperature: 0.6,
  });
  assert.equal(sent[1].max_tokens, 2048);
  assert.equal(sent[1].temperature, 0.6);
});

test("Claude Agent 请求将 system、工具说明、调用与结果放入原生字段，每步独立核对", async (t) => {
  const { sent, approve } = transport(t, [use, answer]);
  const step = await toolChat(code, "查看目录", [], signal, approve);
  assert.deepEqual(step.call, {
    id: call.id,
    name: call.name,
    args: call.input,
  });
  assert.equal(sent[0].messages.length, 1);
  assert.equal(typeof sent[0].system, "string");
  assert.equal(sent[0].messages[0].role, "user");
  assert.ok(
    sent[0].tools.some(
      (x) => x.name === "read_book" && x.input_schema.type === "object",
    ),
  );
  assert.ok(sent[0].tool_choice.disable_parallel_tool_use);
  const result = JSON.stringify({ 目录: [{ 标题: "灯光" }] });
  const reply = await toolChat(
    code,
    "查看目录",
    [{ call: step.call, result }],
    signal,
    approve,
  );
  assert.equal(reply.answer, "江岸灯火。");
  assert.deepEqual(sent[1].messages.slice(1), [
    { role: "assistant", content: [call] },
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: call.id, content: result }],
    },
  ]);
  assert.equal(sent[0].messages[0].content.includes("灯光"), false);
  assert.equal(sent.length, 2);
});

const invoke = {
  role: "assistant",
  content: "",
  tool_calls: [
    {
      type: "function",
      id: call.id,
      function: { name: call.name, arguments: JSON.stringify(call.input) },
    },
  ],
};

test("Claude 恢复 Pi 分支中的普通问答与暂停决定，下一轮工具回传仍逐次核对", async (t) => {
  const { sent, approve } = transport(t, [answer, use, answer]);
  const post = (messages) =>
    inference(code, approve).post(route, JSON.stringify({ model, messages }));
  const rows = [];
  function add(question, output, paused = false, parent) {
    rows.unshift({
      time: 1700000000000 + rows.length,
      turn: {
        thread: "1",
        question,
        paused,
        decisions: paused ? ["留在码头"] : undefined,
      },
      output,
    });
    linkTurn(rows, parent, [], () => crypto.randomUUID());
    return rows[0].pi.id;
  }
  const rootId = add("他是谁？", "一名船员。");
  const pausedId = add("要出海吗？", "未回传的暂停说明", true);
  add("另一分支", "风暴来了", false, rootId);
  const { raw } = piFile(rows, 1);
  const system = { role: "system", content: "创作助手" };
  const question = { role: "user", content: "继续" };
  const pair = piResume(raw, rows, rootId).history;
  await post([system, ...pair, question]);
  assert.deepEqual(sent[0].messages, [
    { role: "user", content: "他是谁？" },
    { role: "assistant", content: "一名船员。" },
    question,
  ]);
  const history = piResume(raw, rows, pausedId).history;
  const resumed = [system, ...history, question];
  await post(resumed);
  assert.deepEqual(sent[1].messages, [...history, question]);
  assert.equal(sent[1].messages[2].role, "user");
  assert.match(sent[1].messages[2].content, /留在码头/);
  const result = '{"目录":["归航"]}';
  await post([
    ...resumed,
    invoke,
    { role: "tool", tool_call_id: call.id, content: result },
  ]);
  assert.deepEqual(sent[2].messages, [
    ...history,
    question,
    { role: "assistant", content: [call] },
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: call.id, content: result }],
    },
  ]);
  assert.doesNotMatch(
    JSON.stringify(sent),
    /风暴来了|另一分支|未回传的暂停说明/,
  );
});

test("Claude 历史不能以助手开始或结束，工具调用后只接受逐对匹配的工具记录", () => {
  const user = { role: "user", content: "继续" };
  const reply = { role: "assistant", content: "回答" };
  const result = { role: "tool", tool_call_id: call.id, content: "{}" };
  for (const messages of [
    [reply, user],
    [user, reply],
    [user, reply, reply, user],
    [user, { ...reply, tool_calls: [] }, user],
    [user, { ...reply, tool_call_id: call.id }, user],
    [user, { ...user, tool_calls: invoke.tool_calls }],
    [user, reply, invoke, result],
    [user, invoke],
    [user, invoke, user, result],
    [user, invoke, { ...result, tool_call_id: "wrong" }],
    [user, invoke, result, invoke, result],
    [user, invoke, result, user],
    [user, invoke, result, reply, user],
    [user, { ...invoke, content: "未核对的附加内容" }, result],
  ])
    assert.throws(
      () => claudeBody(JSON.stringify({ model, messages }), model),
      /格式不正确/,
    );
});

const events = [
  { type: "message_start", message: first },
  {
    type: "content_block_start",
    index: 0,
    content_block: { type: "thinking", thinking: "" },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "thinking_delta", thinking: "不可见" },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "signature_delta", signature: "synthetic" },
  },
  { type: "content_block_stop", index: 0 },
  {
    type: "content_block_start",
    index: 1,
    content_block: { type: "text", text: "" },
  },
  { type: "ping" },
  {
    type: "content_block_delta",
    index: 1,
    delta: { type: "text_delta", text: "海" },
  },
  {
    type: "content_block_delta",
    index: 1,
    delta: { type: "text_delta", text: "🌊" },
  },
  { type: "content_block_stop", index: 1 },
  {
    type: "message_delta",
    delta: { stop_reason: "end_turn" },
    usage: { output_tokens: 6 },
  },
  { type: "message_stop" },
];
const feed = (list) =>
  list
    .map(
      (e) => "event: " + e.type + "\r\ndata: " + JSON.stringify(e) + "\r\n\r\n",
    )
    .join("");
test("Claude SSE 跨字节、跨行及思考块，message_stop 完整抵达后才成功", async (t) => {
  const bytes = new TextEncoder().encode(": ping\r\n" + feed(events));
  const stream = new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 3)
        c.enqueue(bytes.slice(i, i + 3));
      c.close();
    },
  });
  const { sent, approve } = transport(t, [new Response(stream)]);
  const parts = [];
  const r = await streamLocal(
    code,
    "开篇",
    (s) => parts.push(s),
    signal,
    approve,
  );
  assert.deepEqual(parts, ["海", "海🌊"]);
  assert.equal(r.output, "海🌊");
  assert.equal(r.inputTokens, 12);
  assert.equal(r.outputTokens, 6);
  assert.equal(sent[0].stream, true);
});

test("截断、工具重复、错误和伪结束均不进入成功路径", async (t) => {
  for (const response of [
    { ...answer, stop_reason: "max_tokens" },
    { ...answer, stop_reason: "refusal" },
    { ...answer, role: "user" },
    { ...answer, content: [] },
    { ...use, content: [call, call] },
    { ...use, content: [{ ...call, input: "{}" }] },
    { ...use, stop_reason: "end_turn" },
    { type: "error", error: { message: "x" } },
  ])
    assert.throws(() => claudeReply(response), IncompleteReply);
  const { approve } = transport(t, [
    new Response(feed(events.slice(0, -1))),
    new Response(feed(events).replace("end_turn", "max_tokens")),
    new Response(
      feed(events.slice(0, -2)) + 'event: error\ndata: {"type":"error"}\n',
    ),
    new Response(feed(events.slice(0, -2)) + "data: [DONE]\n"),
    new Response(feed(events.slice(0, -2).concat(events.at(-1)))),
    new Response(feed(events).replace('"index":0', '"index":8')),
    use,
    { ...use, content: [{ ...call, name: "delete_book" }] },
  ]);
  for (let i = 0; i < 6; i++)
    await assert.rejects(streamLocal(code, "片段", () => {}, signal, approve));
  await assert.rejects(runLocal(code, "合成", "续写", approve));
  await assert.rejects(toolChat(code, "无效调用", [], signal, approve));
  const reader = claudeEventReader();
  reader("event: message_start");
  assert.throws(() => reader('data: {"type":"ping"}'));
});

test("草稿生成只发送最后一次确认的改稿材料，不附历史工具或密钥", async (t) => {
  const { sent, approve } = transport(t, [answer]);
  const result = JSON.stringify({ 作者要求: "改写这一行", 原文: "虚构内容" });
  await toolChat(
    code,
    "不应带入前轮",
    [{ call: { id: "r", name: "write_prose", args: {} }, result }],
    signal,
    approve,
  );
  assert.equal(sent[0].messages[0].content, result);
  assert.equal(sent[0].tools, undefined);
  assert.equal(sent[0].tool_choice, undefined);
  assert(!JSON.stringify(sent[0]).includes("不应带入前轮"));
});

test("达到工具回传上限后保留原工具定义，只接受文字答复", async (t) => {
  const steps = Array.from({ length: maxToolSteps }, (_, i) => ({
    call: { id: "r" + i, name: "list_chapters", args: {} },
    result: "{}",
  }));
  const { sent, approve } = transport(t, [answer, use]);
  await toolChat(code, "查看目录", steps, signal, approve);
  assert.equal(sent[0].messages.length, 2 * maxToolSteps + 1);
  assert.ok(sent[0].tools.some((t) => t.name === "list_chapters"));
  assert.deepEqual(sent[0].tool_choice, { type: "none" });
  await assert.rejects(toolChat(code, "查看目录", steps, signal, approve));
});

test("Claude 拒绝错误模型和错误工具归属，取消和无效密钥均无网络请求", async () => {
  const raw = {
    model,
    messages: [{ role: "user", content: "虚构" }],
    stream: false,
  };
  for (const patch of [
    { model: "wrong" },
    { messages: [] },
    { messages: [{ role: "tool", tool_call_id: "fake", content: "x" }] },
    { temperature: 1.5 },
    { temperature: 1, top_p: 0.4 },
  ]) {
    assert.throws(() =>
      claudeBody(JSON.stringify({ ...raw, ...patch }), model),
    );
  }
  let requests = 0;
  const fake = async () => {
    requests++;
    throw Error("unexpected");
  };
  for (const key of ["", "bad\r\nvalue", " ", null, undefined])
    await assert.rejects(
      inference(code, { authorize: async () => key }, fake).post(
        route,
        JSON.stringify(raw),
      ),
    );
  const stop = new AbortController();
  await assert.rejects(
    inference(
      code,
      {
        signal: stop.signal,
        authorize: async () => {
          stop.abort();
          return secret;
        },
      },
      fake,
    ).post(route, JSON.stringify(raw)),
  );
  await assert.rejects(
    inference(code, { authorize: async () => secret }, fake).post(
      endpoint,
      JSON.stringify(raw),
    ),
  );
  assert.equal(requests, 0);
});
