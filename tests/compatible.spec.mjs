import { test } from "node:test";
import assert from "node:assert/strict";
import { streamLocal } from "../src/services/stream.ts";
import { runLocal } from "../src/services/workflow.ts";
test("本机兼容 SSE 分片、截断失败、无协议回退", async () => {
  const line = 'data: {"choices":[{"delta":{"content":"潮"}}]}\n\n';
  const finish =
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
  const calls = [];
  const invoke = (body) =>
    streamLocal(
      "[v1] 本机",
      "合成",
      () => {},
      new AbortController().signal,
      async (url, options) => {
        calls.push(url);
        assert.equal(JSON.parse(options.body).model, "本机");
        return new Response(
          new ReadableStream({
            start(controller) {
              for (const b of Buffer.from(body))
                controller.enqueue(Uint8Array.of(b));
              controller.close();
            },
          }),
        );
      },
    );
  assert.equal((await invoke(line + finish)).output, "潮");
  await assert.rejects(invoke(line));
  await assert.rejects(invoke(line + "data: [DONE]\n"));
  await assert.rejects(
    runLocal("[v1] 本机", "合成", "续写", async (url) => {
      calls.push(url);
      return Response.json({
        choices: [{ message: { content: "截断" }, finish_reason: "length" }],
      });
    }),
  );
  assert.deepEqual(
    calls,
    Array(4).fill("http://127.0.0.1:11434/v1/chat/completions"),
  );
});
