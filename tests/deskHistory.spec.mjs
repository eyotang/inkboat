import { test } from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/core/library.ts";
import { legacy } from "../src/exchange/legacy.ts";
import {
  pack,
  unpack,
  exportArchive,
  importArchive,
} from "../src/exchange/archive.ts";

test("ZIP 全文预览只显示同书同人版本，不把异书同号当成已有本书历史", () => {
  const data = initial();
  data.books[0].chapters[0].history = ["本书"];
  const zip = unpack(exportArchive(data));
  const [v] = zip.w.versions;
  zip.w.versions.push(
    { ...v, bookId: 99, id: "foreign", textContent: "异书" },
    { ...v, userId: "other", id: "other", textContent: "他人" },
  );
  const raw = pack(zip),
    current = importArchive(raw, "test").data;
  assert.deepEqual(current.books[0].chapters[0].history, ["本书"]);
  current.books[0].chapters[0].history.push("异书");
  const copy = unpack(exportArchive(current, raw));
  assert.equal(
    copy.w.versions.filter(
      (x) => String(x.bookId) === String(v.bookId) && x.textContent === "异书",
    ).length,
    1,
  );
});
test("SQLite 读取同时检查版本载荷和索引，允许无归属字段的早期版本", async () => {
  const versions = [
    { bookId: 7, chapterId: 4, userId: "reader", textContent: "正常" },
    { bookId: 8, textContent: "异书" },
    { userId: "someone", textContent: "他人" },
    { chapterId: 3, textContent: "异章" },
    { textContent: "旧稿" },
  ];
  const tables = {
    local_books: [{ id: 7, title: "测试书", payload: "{}" }],
    local_volumes: [{ id: 2, bookId: 7, payload: '{"title":"卷"}' }],
    local_chapters: [
      { id: 4, bookId: 7, volumeId: 2, payload: '{"title":"第一章"}' },
    ],
    chapter_contents: [
      {
        bookId: 7,
        chapterId: 4,
        userId: "reader",
        payload: '{"textContent":"现稿"}',
      },
    ],
    chapter_versions: versions.map((row) => ({
      chapterId: 4,
      payload: JSON.stringify(row),
    })),
  };
  const data = await legacy(
    async (sql) =>
      sql.includes("quick_check")
        ? [{ quick_check: "ok" }]
        : (tables[sql.split(" FROM ")[1]?.split(" ")[0]] ?? []),
    "fixture",
  );
  assert.deepEqual(data.books[0].chapters[0].history, ["正常", "旧稿"]);
});
test("嵌套列表与引用保留标记，改写不覆盖旧快照，ZIP 往返仍可恢复", async () => {
  const { write, restore, snapshot } = await import("../src/core/library.ts");
  const { richSpan } = await import("../src/core/textBlocks.ts");
  const data = initial(),
    c = data.books[0].chapters[0];
  const line = (text) => ({
    type: "paragraph",
    content: [{ type: "text", text, marks: [{ type: "bold" }] }],
  });
  const doc = {
    type: "doc",
    content: [
      {
        type: "orderedList",
        content: [{ type: "listItem", content: [line("渔火")] }],
      },
      { type: "blockquote", content: [line("长夜")] },
    ],
  };
  c.body = "渔火\n长夜";
  c.rich = doc;
  c.formatted = { doc, body: c.body };
  assert.deepEqual(richSpan(doc, c.body, 0, 2), { from: 3, to: 5 });
  assert.deepEqual(richSpan(doc, c.body, 3, 5), { from: 10, to: 12 });
  assert.equal(richSpan(doc, "不匹配", 0, 1), null);
  snapshot(c);
  write(c, "渔火\n长夜未央");
  assert.equal(c.rich.content[1].content[0].content[0].marks[0].type, "bold");
  assert.equal(doc.content[1].content[0].content[0].text, "长夜");
  const copy = importArchive(exportArchive(data), "test").data.books[0]
    .chapters[0];
  assert.deepEqual(copy.rich, c.rich);
  restore(copy, 0);
  assert.equal(copy.body, "渔火\n长夜");
  assert.deepEqual(copy.rich, doc);
});
