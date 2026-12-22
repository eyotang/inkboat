import test from "node:test";
import assert from "node:assert/strict";
import { typingBurst } from "../src/core/typingBurst.ts";
import { themes } from "../src/core/skin.ts";

test("三簇火苗分别取样，最后一簇结束时清理，重绘不消耗新随机数", () => {
  const values = [
    0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.1, 0.3, 0.5, 0.7, 0.9, 0.8, 0.4, 0.1,
    0.3, 0.5, 0.6, 0.7, 0.8, 0.9,
  ];
  let n = 0;
  const burst = typingBurst("fire", themes.new, () => values[n++]);
  assert.deepEqual(
    burst.flames.map((f) => f.duration),
    [810, 720, 870],
  );
  assert.deepEqual(
    burst.flames.map((f) => f.rise),
    [76, 88, 88],
  );
  assert.equal(burst.duration, 870);
  assert.equal(n, 21);
});
test("泼墨方向和直径与主题独立，涟漪和云烟不取随机数", () => {
  const burst = typingBurst("splash", themes.green, () => 0.5);
  assert.equal(burst.duration, 600);
  assert.equal(burst.ink, themes.green.ink);
  assert.equal(burst.drops.length, 4);
  for (const d of burst.drops) {
    assert.equal(d.size, 5);
    assert.equal(d.dx, -25);
    assert.ok(Math.abs(d.dy) < 1e-8);
  }
  assert.equal(typingBurst("mist", themes.yellow, assert.fail).duration, 1000);
  assert.equal(typingBurst("ripple", themes.dark, assert.fail).duration, 700);
});
test("鼓励文字沿用四种纸张的配色，字号保留小数，横向偏移独立", () => {
  for (const theme of Object.values(themes)) {
    const expected = [
      theme.warning,
      theme.danger.fill,
      theme.accent,
      theme.chartAI,
    ];
    for (let i = 0; i < 4; i++) {
      const queue = [0.11, i / 4, 0.0625, 0.125];
      const b = typingBurst("cheer", theme, () => queue.shift());
      assert.equal(b.text, "妙笔");
      assert.equal(b.color, expected[i]);
      assert.equal(b.size, 12.5);
      assert.equal(b.side, -15);
      assert.equal(b.duration, 1000);
    }
  }
});
