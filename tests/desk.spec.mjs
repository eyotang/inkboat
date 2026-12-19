import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, initial } from "../src/core/library.ts";
import { scan, textLibrary } from "../src/core/desk.ts";

test("文本去 BOM，保留行尾空行，拒绝空文和疑似坏编码", () => {
  assert.equal(
    textLibrary("a.TXT", "\ufeff风\r\n\n").books[0].chapters[0].body,
    "风\r\n\n",
  );
  for (const v of ["", "  ", "风\0", "\ufffd"])
    assert.throws(() => textLibrary("a.txt", v));
});
test("词库字面匹配、去重、设置兼容旧库", () => {
  assert.equal(scan("甲\n.*，.*", ".*，.*"), ".* × 2 · 首见第 2 行");
  const data = initial();
  delete data.preferences.fontSize;
  delete data.preferences.lineHeight;
  delete data.preferences.terms;
  delete data.books[0].jot;
  assert.deepEqual(decode(JSON.stringify(data)), initial());
  data.preferences.fontSize = 99;
  assert.throws(() => decode(JSON.stringify(data)));
});
