import test from "node:test";
import assert from "node:assert/strict";
import {
  bottomGap,
  followCaret,
  validBaseline,
} from "../src/core/typewriter.ts";
import { decode, initial } from "../src/core/library.ts";

test("打字机基准线只向下跟随新输入，章尾留白与可滚动距离一致", () => {
  for (const value of [40, 50, 60, 70]) {
    const gap = bottomGap(501, value);
    const line = 501 - gap;
    assert.equal(followCaret(0, 501, 1200, line, value), 0);
    assert.equal(followCaret(0, 501, 1200, line + 1, value), 1);
    assert.equal(followCaret(40, 501, 1200, line - 13, value), 40);
    assert.equal(followCaret(0, 501, 1200, 1200, value), 1200 + gap - 501);
    assert.equal(followCaret(0, 501, 1200, 2000, value), 1200 + gap - 501);
  }
  assert.equal(followCaret(0, 501, 1100, 1100, 0), 0);
  assert.equal(bottomGap(501, 0), 0);
  assert.equal(followCaret(56, 0, 900, 800, 50), 56);
});
test("旧档默认关闭打字机，越界与非数字基准线不能写回", () => {
  const library = initial();
  delete library.preferences.typewriter;
  assert.equal(decode(JSON.stringify(library)).preferences.typewriter, 0);
  for (const bad of [39, 80, "50", true, -1, 40.1]) {
    assert.equal(validBaseline(bad), false);
    library.preferences.typewriter = bad;
    assert.throws(() => decode(JSON.stringify(library)), /打字机/);
  }
});
test("小数滚动量只对超出基准线的距离取整", () => {
  assert.equal(followCaret(37.5, 501, 1200, 600, 50), 349.5);
  assert.equal(followCaret(0, 500.5, 1200, 600, 50), 350);
});
