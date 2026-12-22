import { test } from "node:test";
import assert from "node:assert/strict";
import { previewFolder, recoveredBook } from "../src/exchange/folderRestore.ts";
const make = (rows) =>
  previewFolder({ directory: "目录", warnings: [], files: rows });
const item = (id, info = {}, dir = "第二卷_-4") => ({
  path: "江南_-9/" + dir + "/旧标题_" + id + "/20260504-230000.json",
  content: JSON.stringify({
    bookId: -9,
    volumeId: -4,
    chapterId: id,
    title: "第" + Math.abs(id) + "章",
    textContent: "雪。",
    ...info,
  }),
});
const ref = (reference, time = "2026-06-01") => ({
  path: "江南_-9/资料/20260601-000000.json",
  content: JSON.stringify({
    bookId: -9,
    version: 1,
    exportedAt: time,
    reference,
  }),
});
test("移卷与改名只取最新，同一时刻采用排版稿，目录以最新卷名和记录顺序为准", () => {
  const doc = { type: "doc", content: [] };
  const out = make([
    item(-2, { backupAt: 1, volumeId: 10 }, "旧卷_10"),
    item(-2, { backupAt: 10, contentJson: doc, orderNo: 2 }, "南风_-4"),
    item(-2, { backupAt: 10 }),
    item(-10, { backupAt: 2, orderNo: 1 }),
  ]);
  assert.equal(out.books[0].words, 4);
  const b = recoveredBook(out.books[0]);
  assert.deepEqual(
    b.chapters.map((c) => c.title),
    ["第10章", "第2章"],
  );
  assert.equal(b.chapters[1].volume, "南风");
  assert.deepEqual(b.chapters[1].rich, doc);
});
test("TXT 目录与残缺布局给出提示，按中文章号排序", () => {
  const out = make([
    {
      path: "江南_-9\\第二卷_-4\\第十二章_-12\\20260612-163000.txt",
      content: "风 雪",
    },
    item(-2, { contentJson: {} }),
    { path: "20260612-163000.txt", content: "未知" },
  ]);
  assert.equal(out.warnings.length, 4);
  assert.deepEqual(
    recoveredBook(out.books[0]).chapters.map((c) => c.body),
    ["雪。", "风 雪"],
  );
});
test("仅资料的作品也可恢复，取最新资料，解除失效分组与关系", () => {
  const src = make([
    ref({
      characters: [{ id: 1, name: "新", groupId: 9 }],
      characterRelations: [{ id: 8, fromId: 1, toId: 2 }],
    }),
    ref({ characters: [] }, "2026-05-01"),
  ]).books[0];
  assert.match(src.summary, /角色 1/);
  const b = recoveredBook(src);
  assert.equal(b.chapters.length, 0);
  assert.equal(b.cards[0].title, "新");
  assert.deepEqual(b.legacy.reference.characterRelations, []);
  assert.equal(b.legacy.reference.characters[0].groupId, null);
  assert.equal(src.reference.characters[0].groupId, 9);
});
test("异常归属不能混入新作品", () =>
  assert.throws(() =>
    recoveredBook(
      make([
        item(1),
        ref({ characters: [{ id: 2, name: "别书", bookId: 999 }] }),
      ]).books[0],
    ),
  ));
