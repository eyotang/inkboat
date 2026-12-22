import { test } from "node:test";
import assert from "node:assert/strict";
import { qrMatrix } from "../src/exchange/qr.ts";
import { loginCodeSize, loginGrid } from "../src/state/qr.ts";

test("模拟 HTTPS 和扫码数据的寻像图形、静区、模块坐标与压缩绘制矩阵一致", () => {
  for (const data of [
    "https://example.invalid/scan?v=offlinetest",
    "weixin://fake/confirm?session=local-example",
    "z".repeat(512),
  ]) {
    const matrix = qrMatrix(data),
      size = matrix.length;
    assert.equal((size - 17) % 4, 0);
    assert.ok(
      matrix.every(
        (row) =>
          row.length === size && row.every((cell) => typeof cell === "boolean"),
      ),
    );
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ]) {
      for (let i = 0; i < 7; i++)
        for (let j = 0; j < 7; j++) {
          const border = Math.min(i, j, 6 - i, 6 - j);
          assert.equal(matrix[y + j][x + i], border !== 1);
        }
    }
    const { step, runs, error } = loginGrid(data);
    assert.equal(error, "");
    assert.ok(step >= 2);
    const quiet = Math.floor((loginCodeSize - step * size) / 2);
    assert.ok(quiet >= 4 * step);
    const reconstructed = Array.from({ length: size }, () =>
      Array(size).fill(false),
    );
    for (const run of runs) {
      const col = (run.x - quiet) / step,
        row = (run.y - quiet) / step;
      assert.ok(Number.isInteger(col) && Number.isInteger(row));
      assert.equal(run.width % step, 0);
      assert.ok(
        run.x >= quiet &&
          run.y >= quiet &&
          run.x + run.width <= loginCodeSize - quiet &&
          run.y + step <= loginCodeSize - quiet,
      );
      reconstructed[row].fill(true, col, col + run.width / step);
    }
    assert.deepEqual(reconstructed, matrix);
  }
});
test("二维码刷新内容变化，超长、多行和非 ASCII 内容不被静默截断", () => {
  assert.notDeepEqual(qrMatrix("fixture-1"), qrMatrix("fixture-2"));
  for (const input of [
    "",
    null,
    "a\nb",
    "a\rb",
    "a\u0000b",
    "含中文",
    "x".repeat(513),
  ]) {
    assert.throws(() => qrMatrix(input));
    assert.ok(loginGrid(input).error);
    assert.deepEqual(loginGrid(input).runs, []);
  }
});
