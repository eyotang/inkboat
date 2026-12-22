import test from "node:test";
import assert from "node:assert/strict";
import { entityLines, entityHits } from "../src/core/plainEntityLayout.ts";
import { entityIndex } from "../src/core/entityHighlights.ts";
const scan = entityIndex([{ title: "沈川", kind: "角色" }], []).scan;
const line = (text, y, width, x = 0) => ({
  text,
  bounds: { origin: { x, y }, size: { width, height: 30 } },
});
const frame = { size: 20, left: 10, offset: 0, height: 90 };
test("跨行名称分成两块，空行和重复段不挪动 UTF-16 下标", () => {
  const text = "🌊沈川\n\n沈川";
  const rows = entityLines(text, [
    line("🌊沈", 0, 42),
    line("川\n", 30, 21),
    line("\n", 60, 0),
    line("沈川", 90, 42, 25),
  ]);
  assert.deepEqual(
    rows.map((r) => r.start),
    [0, 3, 5, 6],
  );
  const hits = entityHits(rows, scan(text), frame, () => 20);
  assert.deepEqual(
    hits.map((h) => [h.left, h.right, h.top]),
    [
      [31, 52, 3],
      [10, 31, 33],
    ],
  );
  assert.deepEqual(
    entityHits(rows, scan(text), { ...frame, offset: -90 }, () => 20).map(
      (h) => [h.left, h.right, h.top],
    ),
    [[35, 77, 93]],
  );
});
test("长章只测可见行，半角引号不会当作全角汉字", () => {
  const text = "“沈川。\n".repeat(5000);
  const rows = entityLines(
    text,
    Array.from({ length: 5000 }, (_, i) => line("“沈川。\n", i * 30, 73)),
  );
  const calls = [];
  const hits = entityHits(
    rows,
    scan(text),
    { ...frame, offset: -4997 * 30 },
    (s) => {
      calls.push(s);
      return 9;
    },
  );
  assert.deepEqual(calls, ["“"]);
  assert.equal(hits.length, 3);
  assert.deepEqual(
    hits.map((h) => [h.left, h.right]),
    Array(3).fill([20, 62]),
  );
});
