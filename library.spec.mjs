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

test("恢复保留同文不同格式，已有重复历史不被清洗", async () => {
  const { chapter, snapshot, restore, write } = await import("./library.ts");
  const c = chapter(1);
  c.body = "甲";
  c.history = ["旧", "旧"];
  snapshot(c);
  snapshot(c);
  assert.deepEqual(c.history, ["甲", "旧", "旧"]);
  const heading = {
    body: "甲",
    doc: { type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] },
  };
  c.formatted = heading;
  snapshot(c);
  assert.equal(c.history.length, 4);
  restore(c, 1);
  assert.equal(c.formatted, null);
  assert.deepEqual(c.history, ["甲", "旧", "旧"]);
  restore(c, 0);
  assert.deepEqual(c.formatted, heading);
  assert.deepEqual(c.history, ["旧", "旧", "甲"]);
  write(c, "甲乙");
  snapshot(c);
  const before = JSON.stringify(c);
  restore(c, 0);
  assert.equal(JSON.stringify(c), before);
  restore(c, 1);
  assert.deepEqual(c.formatted, heading);
  assert.equal(c.history.filter((x) => x === "甲乙").length, 1);
});
