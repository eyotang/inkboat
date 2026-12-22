import { test } from "node:test";
import { strict as assert } from "node:assert";
import { initial, decode, typingEffects } from "../src/core/library.ts";

test("新库默认涟漪，旧书库兼容无特效，六种写作特效逐一校验，异常值不进入绘制层", () => {
  const data = initial();
  assert.equal(data.preferences.typingEffect, "ripple");
  assert.equal(decode(null).preferences.typingEffect, "ripple");
  delete data.preferences.typingEffect;
  assert.equal(decode(JSON.stringify(data)).preferences.typingEffect, "none");
  assert.deepEqual(
    typingEffects.map(({ value }) => value),
    ["splash", "ripple", "mist", "fire", "cheer", "none"],
  );
  for (const { value } of typingEffects) {
    data.preferences.typingEffect = value;
    assert.equal(decode(JSON.stringify(data)).preferences.typingEffect, value);
  }
  for (const invalid of [false, 1, [], "demo", {}]) {
    data.preferences.typingEffect = invalid;
    assert.throws(() => decode(JSON.stringify(data)), /打字特效异常/);
  }
});

test("没有任何偏好或明确关闭反馈的旧库，升级后继续保持安静", () => {
  const d = initial();
  d.preferences.typingEffect = "none";
  d.preferences.tone = 0;
  for (const snapshot of [d, { ...d, preferences: undefined }]) {
    const prefs = decode(JSON.stringify(snapshot)).preferences;
    assert.equal(prefs.tone, 0);
    assert.equal(prefs.typingEffect, "none");
  }
});
