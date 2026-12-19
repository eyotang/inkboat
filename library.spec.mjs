import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  decode,
  chapter,
  book,
  count,
  snapshot,
  replace,
} from "./library.ts";
test("独立作品、章节和设定可回读", () => {
  const data = initial();
  data.books.push(book(2));
  data.books[1].chapters.push(chapter(2));
  data.books[1].notes = "人物";
  data.books[1].chapters[1].body = "独立";
  assert.equal(data.books[0].chapters[0].body, "");
  assert.deepEqual(decode(JSON.stringify(data)), data);
});
test("损坏数据拒绝载入", () => {
  for (const raw of ["{", "{}", '{"books":[],"index":0}'])
    assert.throws(() => decode(raw));
});
test("非空白字符与字面替换", () => {
  const c = chapter(1);
  c.body = "风. 🌙\n.";
  assert.equal(count(c.body), 4);
  replace(c, ".", "$&");
  assert.equal(c.body, "风$& 🌙\n$&");
  assert.equal(c.history[0], "风. 🌙\n.");
  replace(c, "", "");
  assert.equal(c.history.length, 1);
});
test("快照去重并保留最近十版", () => {
  const c = chapter(1);
  for (let i = 0; i < 13; i++) {
    c.body = String(i);
    snapshot(c);
    snapshot(c);
  }
  assert.equal(c.history.length, 10);
  assert.equal(c.history[0], "12");
});
