import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
test("全局提示词旧库、同名不同文和废稿跨批合并", () => {
  const target = initial(),
    source = initial();
  const card = { kind: "提示词", title: "同名", content: "甲", removed: false };
  target.prompts.push(card);
  source.prompts.push(
    { ...card },
    { ...card, content: "乙" },
    { ...card, removed: true },
  );
  appendLibrary(target, source);
  const again = decode(JSON.stringify(target));
  assert.deepEqual(again.prompts, source.prompts);
  assert.equal(
    decode(JSON.stringify({ ...target, prompts: undefined })).prompts.length,
    0,
  );
  assert.throws(() =>
    decode(JSON.stringify({ ...target, prompts: [{ ...card, kind: "灵感" }] })),
  );
});
