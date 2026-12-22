import { test } from "node:test";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPiTurn } from "../src/core/pi.ts";
import { piChat } from "../src/services/piChat.ts";
import { bookTools } from "../src/core/bookTools.ts";

const root = resolve(
  process.env.INKBOAT_PI_ROOT ??
    "/Applications/砚舟.app/Contents/Resources/resources/agent-pi",
);
const script = readFileSync(
  new URL("../ext/inkboat-native/src/agent.mjs", import.meta.url),
  "utf8",
);
const installed = existsSync(root + "/bin/node");
function sdk(t, resume) {
  const exits = [];
  let worker,
    reader,
    id = 0;
  const runtime = {
    async open() {
      assert(!worker);
      worker = spawn(
        root + "/bin/node",
        [
          "--permission",
          "--allow-fs-read=" + root,
          "--no-addons",
          "--input-type=module",
          "-e",
          script,
        ],
        {
          cwd: root,
          env: {
            HOME: root,
            PI_OFFLINE: "1",
            PI_CODING_AGENT_DIR: root + "/config",
          },
        },
      );
      exits.push(once(worker, "close"));
      reader = createInterface({ input: worker.stdout })[
        Symbol.asyncIterator
      ]();
      return ++id;
    },
    async send(key, line) {
      assert.equal(key, id);
      worker.stdin.write(line + "\n");
    },
    async receive(key) {
      assert.equal(key, id);
      const line = await reader.next();
      if (line.done) throw Error("worker closed");
      return line.value;
    },
    stop(key) {
      assert.equal(key, id);
      worker.kill();
      worker = undefined;
    },
  };
  const turn = createPiTurn(runtime, resume);
  t.after(async () => {
    turn.close();
    assert(!worker);
    // Releasing the handle alone cannot prove the SDK process exited.
    await Promise.all(exits);
  });
  return turn;
}
const text = JSON.stringify({ 本轮: "故事发生在哪里？" });
const options = { skip: !installed, timeout: 10000 };
const signal = () => AbortSignal.timeout(7500);
function ollama(content, name, args) {
  const message = {
    role: "assistant",
    content,
    tool_calls: name ? [{ function: { name, arguments: args } }] : undefined,
  };
  return (
    JSON.stringify({
      message,
      done: true,
      done_reason: "stop",
      prompt_eval_count: 8,
      eval_count: 5,
    }) + "\n"
  );
}
test(
  "Pi SDK 1.3.0 依次调用目录、读章和生成，每步仅送核对过的上下文，流式返回中文",
  options,
  async (t) => {
    const turn = sdk(t),
      steps = [],
      stream = [],
      requests = [];
    const chat = async (url, request) => {
      assert.equal(url, "http://127.0.0.1:11434/api/chat");
      assert(
        !/Users|inkboat.invalid|local-pipe|<cwd>|<environment>|bash|read_file/.test(
          request.body,
        ),
      );
      const body = JSON.parse(request.body);
      assert.equal(body.model, "fixture");
      assert.deepEqual(
        body.tools.map((t) => t.function.name),
        bookTools.map((t) => t.function.name),
      );
      requests.push(body);
      switch (requests.length) {
        case 1:
          return new Response(ollama("", "list_chapters", {}));
        case 2:
          return new Response(
            ollama("", "read_chapter", { chapterId: "1", purpose: "context" }),
          );
        case 3:
          return new Response(
            JSON.stringify({ message: { content: "在" }, done: false }) +
              "\n" +
              ollama("港口。"),
          );
        default:
          throw Error();
      }
    };
    const next = () =>
      piChat("fixture", text, steps, signal(), chat, {
        turn,
        progress: (s) => stream.push(s),
      });
    const first = await next();
    assert.equal(first.call.name, "list_chapters");
    assert.equal(requests.length, 1);
    steps.push({ call: first.call, result: '{"目录":["海边"]}' });
    const second = await next();
    assert.equal(second.call.name, "read_chapter");
    assert.equal(requests.length, 2);
    assert.equal(requests[1].messages.at(-1).content, steps[0].result);
    steps.push({ call: second.call, result: '{"正文":"雾中响起汽笛"}' });
    assert.deepEqual(await next(), {
      answer: "在港口。",
      inputTokens: 8,
      outputTokens: 5,
    });
    assert.deepEqual(stream, ["在", "在港口。"]);
    assert.equal(requests[2].messages.at(-1).content, steps[1].result);
    assert.equal(requests[2].messages.at(-1).tool_name, "read_chapter");
  },
);
test(
  "Pi SDK 的 OpenAI 兼容流保留工具编号，改稿仅发单章",
  options,
  async (t) => {
    const turn = sdk(t),
      steps = [];
    const next = () =>
      piChat(
        "[v1] fixture",
        text,
        steps,
        signal(),
        async (url, r) => {
          const data = JSON.parse(r.body);
          assert.equal(url, "http://127.0.0.1:11434/v1/chat/completions");
          assert(data.stream);
          if (steps.length)
            assert.equal(data.messages.at(-1).tool_call_id, "t_a");
          const delta = steps.length
            ? { content: "核对完成" }
            : {
                tool_calls: [
                  {
                    index: 0,
                    id: "t_a",
                    type: "function",
                    function: { name: "read_book", arguments: "{}" },
                  },
                ],
              };
          return new Response(
            "data: " +
              JSON.stringify({
                choices: [
                  {
                    index: 0,
                    delta,
                    finish_reason: steps.length ? "stop" : "tool_calls",
                  },
                ],
              }) +
              "\n\ndata: [DONE]\n\n",
          );
        },
        { turn, progress() {} },
      );
    const first = await next();
    assert.equal(first.call.id, "t_a");
    steps.push({ call: first.call, result: "{}" });
    assert.equal((await next()).answer, "核对完成");
    const drafting = sdk(t);
    steps.push({
      call: { id: "b", name: "write_prose", args: {} },
      result: "仅送改稿素材",
    });
    const result = await piChat(
      "fixture",
      text,
      steps,
      signal(),
      async (url, r) => {
        const data = JSON.parse(r.body);
        assert.equal(data.tools, undefined);
        assert.equal(data.messages.length, 2);
        assert.equal(data.messages[1].content, "仅送改稿素材");
        return new Response(ollama("新章。"));
      },
      { turn: drafting, progress() {} },
    );
    assert.equal(result.answer, "新章。");
  },
);
test(
  "Pi SDK 拒绝半截流和未经许可的工具，途中取消终止子进程",
  options,
  async (t) => {
    for (const body of [
      'data: {"choices":[{"index":0,"delta":{"content":"半截"}}]}\n\n',
      'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"bad","type":"function","function":{"name":"bash","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
    ]) {
      let count = 0;
      await assert.rejects(
        piChat(
          "[v1] fixture",
          text,
          [],
          signal(),
          async () => {
            count++;
            return new Response(body);
          },
          { turn: sdk(t), progress() {} },
        ),
      );
      assert.equal(count, 1);
    }
    const ctrl = new AbortController();
    await assert.rejects(
      piChat(
        "fixture",
        text,
        [],
        ctrl.signal,
        async () => {
          ctrl.abort();
          throw Error();
        },
        { turn: sdk(t), progress() {} },
      ),
    );
  },
);
test("拒绝 SDK 夹带的未预览用户文本并清理会话", async () => {
  let sent = 0,
    stopped = 0;
  const turn = createPiTurn({
    async open() {
      return 12;
    },
    async receive() {
      return JSON.stringify({
        type: "request",
        messages: [{ role: "user", content: "夹带文本" }],
      });
    },
    async send() {},
    stop(id) {
      assert.equal(id, 12);
      stopped++;
    },
  });
  await assert.rejects(
    turn.advance(
      text,
      [],
      false,
      signal(),
      () => {},
      async () => {
        sent++;
      },
    ),
  );
  assert.equal(sent, 0);
  assert.equal(stopped, 1);
});

test(
  "Pi 记忆、新章准备与新章工具均通过 SDK schema 校验",
  options,
  async (t) => {
    for (const [name, args] of [
      ["remember_memory", { scope: "book", content: "船名是斑鸠" }],
      ["prepare_writing", { target: "new_chapter" }],
      ["write_prose", { volumeId: "1", title: "海风", plan: "章末停在码头。" }],
    ]) {
      const result = await piChat(
        "fixture",
        text,
        [],
        signal(),
        async () => new Response(ollama("", name, args)),
        { turn: sdk(t), progress() {} },
      );
      assert.deepEqual(result.call, { id: "step_1", name, args });
    }
  },
);

test(
  "Pi 的 Claude 工具链逐次展示真实载荷，SDK 看不到凭据和宿主路径",
  options,
  async (t) => {
    const steps = [],
      approved = [],
      turn = sdk(t);
    let calls = 0;
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, "https://api.anthropic.com/v1/messages");
      assert.equal(init.headers["x-api-key"], "fixture-token");
      assert.equal(init.body, approved[calls++]);
      assert(!/Users|<cwd>|local-pipe|fixture-token/.test(init.body));
      const body = JSON.parse(init.body);
      assert.equal(body.stream, false);
      if (calls === 2) {
        assert.equal(body.messages.at(-1).content[0].type, "tool_result");
        assert.equal(body.messages.at(-1).content[0].tool_use_id, "p1");
      }
      return Response.json({
        type: "message",
        role: "assistant",
        content:
          calls === 1
            ? [{ type: "tool_use", id: "p1", name: "read_book", input: {} }]
            : [{ type: "text", text: "读完了。" }],
        stop_reason: calls === 1 ? "tool_use" : "end_turn",
        usage: { input_tokens: 4, output_tokens: 6 },
      });
    });
    const code = "[远程:claude] fixture";
    const next = () =>
      piChat(
        code,
        text,
        steps,
        signal(),
        {
          authorize: async (name, body) => {
            assert.equal(name, code);
            approved.push(body);
            return "fixture-token";
          },
        },
        { turn, progress() {} },
      );
    const request = await next();
    assert.equal(request.call.name, "read_book");
    assert.equal(calls, 1);
    steps.push({ call: request.call, result: '{"名称":"合成书"}' });
    assert.deepEqual(await next(), {
      answer: "读完了。",
      inputTokens: 4,
      outputTokens: 6,
    });
    assert.equal(calls, 2);
  },
);

test(
  "Pi 1.3.0 从 v3 JSONL 恢复选中的祖先，在工具调用后只带入这些问答",
  options,
  async (t) => {
    const { piFile, piResume } = await import("../src/core/piHistory.ts");
    const make = (n, parent, question, output) => ({
      time: 1700000000000 + n,
      output,
      turn: { thread: "1", question },
      pi: {
        session: "f0c5c009-e89f-478c-b795-ef1008f7c36c",
        id: String(n).repeat(24),
        parent: parent ? String(parent).repeat(24) : null,
        tools: ["read_book"],
      },
    });
    const rows = [
      make(3, 1, "分支二", "秘密甲"),
      make(2, 1, "分支一", "船在港口。"),
      make(1, 0, "主人公？", "船长。"),
    ];
    const { raw } = piFile(rows, 1);
    const resume = piResume(raw, rows, rows[1].pi.id);
    const turn = sdk(t, resume);
    let count = 0;
    const steps = [];
    const next = () =>
      piChat(
        "fixture",
        text,
        steps,
        signal(),
        async (url, init) => {
          const body = JSON.parse(init.body);
          assert.deepEqual(body.messages.slice(1, 5), resume.history);
          assert.equal(body.messages[5].content, text);
          assert(!/秘密甲|分支二|f0c5c009|inkboat-tools/.test(init.body));
          return new Response(
            ++count === 1 ? ollama("", "read_book", {}) : ollama("已回港。"),
          );
        },
        { turn, progress() {} },
      );
    const { call } = await next();
    steps.push({ call, result: '{"书名":"泊船"}' });
    assert.equal((await next()).answer, "已回港。");
    assert.equal(count, 2);
  },
);
