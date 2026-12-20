import { test } from "node:test";
import assert from "node:assert/strict";
import { inputTracker } from "../src/core/inputSource.ts";

test("macOS 粘贴回送同文按键时仍计粘贴，下一次实际按键归手写", () => {
  const tracker = inputTracker(), c = { body: "" };
  const text = "一盏灯\n一艘船";
  tracker.paste(c, text);
  tracker.key(c, text);
  assert.equal(tracker.take(c), "paste");
  c.body = text;
  tracker.key(c, "。");
  assert.equal(tracker.take(c), "key");
  tracker.paste(c, "\r\n");
  tracker.key(c, "Enter");
  assert.equal(tracker.take(c), "paste");
});
test("未落字、改稿、切章和失焦都不把粘贴来源带到下一次输入", () => {
  const tracker = inputTracker(), c = { body: "原" };
  tracker.paste(c, "未采用");
  tracker.key(c, "新");
  assert.equal(tracker.take(c), "key");
  tracker.paste(c, "甲");
  assert.equal(tracker.take({ body: c.body }), undefined);
  tracker.paste(c, "乙");
  c.body = "另稿";
  assert.equal(tracker.take(c), undefined);
  tracker.paste(c, "丙");
  tracker.reset();
  assert.equal(tracker.take(c), undefined);
  tracker.paste(c, "丁");
  assert.equal(tracker.take(c), "paste");
  assert.equal(tracker.take(c), undefined);
});
