import test from "node:test";
import assert from "node:assert/strict";
import { streamLocal } from "../src/services/stream.ts";
import { findCards, shiftCard } from "../src/core/cards.ts";
test("NDJSON 逐字节跨 UTF-8 边界及断流保护", async () => {
  const input = Buffer.from('{"response":"潮"}\n{"done":true,"response":"声"}');
  const mock = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const byte of input) controller.enqueue(Uint8Array.of(byte));
          controller.close();
        },
      }),
    );
  const seen = [];
  const signal = new AbortController().signal;
  assert.equal(
    (await streamLocal("local", "test", (v) => seen.push(v), signal, mock))
      .output,
    "潮声",
  );
  assert.deepEqual(seen, ["潮", "潮声"]);
  for (const bad of [
    '{"response":"尾"}',
    '{"error":"oops"}',
    "{",
    '{"done":true,"response":""}',
  ]) {
    await assert.rejects(
      streamLocal(
        "local",
        "test",
        () => {},
        signal,
        async () => new Response(bad),
      ),
    );
  }
});
test("时间线排序不改原卡序，跨类别移动和废稿过滤", () => {
  const card = (title) => ({
    title,
    kind: "时间线",
    removed: false,
    content: "",
  });
  const a = card("冬"),
    b = card("夏"),
    c = card("春"),
    d = card("秋");
  a.title = "02";
  b.title = "01";
  c.kind = d.kind = "角色";
  const cards = [a, c, b, d];
  assert.deepEqual(findCards(cards, "时间线", "", false), [b, a]);
  shiftCard(cards, c, 1);
  assert.deepEqual(cards, [a, d, b, c]);
  c.removed = true;
  assert.deepEqual(findCards(cards, "角色", "", false), [d]);
});
