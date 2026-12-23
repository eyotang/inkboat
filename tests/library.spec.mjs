import {identify} from "../src/core/identity.ts";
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
} from "../src/core/library.ts";
test("独立作品、章节和设定可回读", () => {
  const data = initial();
  data.books.push(book(2));
  identify(data);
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
test("快照去重，默认保留最近二十版，已有十版偏好仍生效", () => {
  assert.equal(initial().preferences.copies, 20);
  for (const keep of [undefined, 10]) {
    const c = chapter(1);
    for (let i = 0; i < 23; i++) {
      c.body = String(i);
      assert.equal(snapshot(c, "手动快照", 1000 + i, keep), true);
      assert.equal(snapshot(c, "手动快照", 2000 + i, keep), false);
    }
    const limit = keep ?? 20;
    assert.deepEqual(
      c.history,
      Array.from({ length: limit }, (_, i) => String(22 - i)),
    );
    assert.equal(c.formats.length, limit);
    assert.deepEqual(
      c.versionMeta.map((m) => m.createdAt),
      Array.from({ length: limit }, (_, i) => 1022 - i),
    );
  }
});

test("恢复保留同文不同格式，已有重复历史不被清洗", async () => {
  const { chapter, snapshot, restore, write } = await import("../src/core/library.ts");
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
  assert.equal(restore(c, 1), true);
  assert.equal(c.formatted, null);
  assert.deepEqual(c.history, ["甲", "甲", "甲", "旧", "旧"]);
  assert.deepEqual(c.formats, [heading, heading, null, null, null]);
  assert.deepEqual(c.versionMeta.slice(0, 2).map(m => m.remark), ["历史恢复前快照", "编辑前快照"]);
  assert.equal(restore(c, 0), true);
  assert.deepEqual(c.formatted, heading);
  assert.deepEqual(c.history, ["甲", "甲", "甲", "甲", "旧", "旧"]);
  assert.deepEqual(c.formats, [null, heading, heading, null, null, null]);
  assert.equal(c.versionMeta[0].remark, "历史恢复前快照");
  write(c, "甲乙");
  snapshot(c);
  const before = JSON.stringify(c);
  restore(c, 0);
  assert.equal(JSON.stringify(c), before);
  restore(c, 1);
  assert.deepEqual(c.formatted, heading);
  assert.equal(c.history.filter((x) => x === "甲乙").length, 2);
  assert.deepEqual(c.versionMeta.slice(0, 2).map(m => m.remark), ["历史恢复前快照", "编辑前快照"]);
});

test("跨闰日月历、连续写作与作品筛选", async () => {
  const { monthGrid, activity } = await import("../src/core/calendar.ts");
  const { initial, book } = await import("../src/core/library.ts");
  const data = initial();
  data.books.push(book(2));
  identify(data);
  data.books[0].chapters[0].days = { "2024-02-29": 4, "2024-03-01": 6 };
  data.books[1].chapters[0].days = { "2024-02-29": 7 };
  const feb = monthGrid(data, new Date(2024, 1, 10), false);
  assert.equal(feb.totals[28], 11);
  assert.equal(feb.weeks.at(-1)[3], 29);
  const summary = activity(data, true, new Date(2024, 2, 1));
  assert.equal(summary.streak, 2);
  assert.deepEqual(summary.week.slice(-2), [4, 6]);
});
test("格式嵌套键序无关，数组顺序和真实样式仍有意义", async () => {
  const { chapter, snapshot, restore, sameJson } = await import("../src/core/library.ts");
  const c = chapter(1);
  const one = {
    type: "heading",
    attrs: { level: 2, extra: { a: 1, b: 2 } },
    content: [
      {
        type: "text",
        text: "甲",
        marks: [{ type: "bold" }, { type: "italic" }],
      },
    ],
  };
  const two = {
    attrs: { extra: { b: 2, a: 1 }, level: 2 },
    content: one.content,
    type: "heading",
  };
  c.body = "甲";
  c.formatted = { body: "甲", doc: { type: "doc", content: [one] } };
  c.history = ["甲", "乙"];
  c.formats = [{ doc: { content: [two], type: "doc" }, body: "甲" }, null];
  snapshot(c);
  assert.equal(c.history.length, 2);
  assert.equal(restore(c, 1), true);
  assert.equal(c.body, "乙");
  assert.equal(c.formatted, null);
  assert.deepEqual(c.history, ["甲", "甲", "乙"]);
  assert.deepEqual(c.formats[0].doc.content, [one]);
  assert.deepEqual(c.formats[1].doc.content, [two]);
  assert.equal(restore(c, 0), true);
  assert.deepEqual(c.formatted.doc.content, [two]);
  assert.equal(sameJson(one, two), true);
  assert.equal(
    sameJson(one, { ...one, attrs: { ...one.attrs, level: 3 } }),
    false,
  );
  const reversed = structuredClone(two);
  reversed.content[0].marks.reverse();
  assert.equal(sameJson(one, reversed), false);
});
