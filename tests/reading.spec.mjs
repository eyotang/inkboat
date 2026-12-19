import test from "node:test";
import assert from "node:assert/strict";
import { segment } from "../src/core/reading.ts";
import { decode, initial } from "../src/core/library.ts";
test("朗读分段不断开 UTF-16 代理对，过滤语音控制标记和空字符，拒绝未知语音", () => {
  const text = "甲".repeat(119) + "🌊" + "晴".repeat(200);
  let pos = 0,
    output = "";
  while (pos < text.length) {
    const { value, end } = segment(text, pos);
    assert.ok(end > pos && value.isWellFormed());
    output += value;
    pos = end;
  }
  assert.equal(output, text);
  assert.equal(segment("[[rate 500]]\0", 0).value, "［［rate 500]] ");
  const d = initial();
  d.preferences.voice = "外部";
  assert.throws(() => decode(JSON.stringify(d)), /朗读/);
});
