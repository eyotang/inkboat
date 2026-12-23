import test from "node:test";
import assert from "node:assert/strict";
import { initial, book, decode, emptyShelf } from "../src/core/library.ts";
import {
  recycle,
  bringBack,
  localCover,
  previewCover,
  groupName,
} from "../src/core/catalog.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";
test("回收站还原索引、附件批次、混排版本，拒绝不完整同批导出", () => {
  const data = initial(),
    first = data.books[0];
  first.groupOverride = "长篇";
  first.coverOverride = localCover(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  data.books.push(book(2));
  const source = exportArchive(data);
  const copy = importArchive(source, "batch").data;
  assert.equal(groupName(copy.books[0]), "长篇");
  assert.equal(previewCover(copy.books[0]), first.coverOverride);
  const c = copy.books[0].chapters[0];
  c.history.push("旧版");
  c.formats.push({
    body: "旧版",
    doc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "旧版", marks: [{ type: "bold" }] }],
        },
      ],
    },
  });
  const before = JSON.stringify(copy);
  assert.ok(recycle(copy, copy.books[0]));
  assert.throws(() => exportArchive(copy, source), /同批/);
  assert.equal(recycle(copy, copy.trash[0].book), false);
  const reopened = decode(JSON.stringify(copy));
  bringBack(reopened, 0);
  assert.deepEqual(reopened, JSON.parse(before));
  reopened.books[0].groupOverride = "续篇";
  reopened.books[0].coverOverride = "";
  const again = importArchive(exportArchive(reopened, source), "second").data;
  assert.equal(groupName(again.books[0]), "续篇");
  assert.equal(previewCover(again.books[0]), "");
});
test("末本书回收后重启仍为空，恢复时保留原身份与内容，不重复创建空白作品", () => {
  const library = initial();
  const original = library.books[0];
  original.name = "归墟之上";
  original.chapters[0].body = "深夜起雾";
  const start = Date.now();
  assert.equal(recycle(library, original), true);
  const reloaded = decode(JSON.stringify(library));
  assert.ok(emptyShelf(reloaded));
  assert.notEqual(reloaded.starterId, original.localBookId);
  assert.ok(reloaded.trash[0].recycledAt >= start);
  assert.equal(recycle(reloaded, reloaded.books[0]), false);
  bringBack(reloaded, 0);
  assert.deepEqual(reloaded.books, [original]);
  assert.equal(reloaded.trash.length, 0);
  assert.equal(reloaded.index, 0);
  assert.equal(emptyShelf(reloaded), false);
});
test("已有空书、带内容的临时书均不被恢复操作覆盖，旧回收条目仍可读", () => {
  const library = initial();
  assert.equal(emptyShelf(library), false);
  recycle(library, library.books[0]);
  delete library.trash[0].recycledAt;
  library.books[0].jot = "不要丢弃的速记";
  const reopened = decode(JSON.stringify(library));
  assert.equal(emptyShelf(reopened), false);
  bringBack(reopened, 0);
  assert.equal(reopened.books.length, 2);
  assert.equal(reopened.books[1].jot, "不要丢弃的速记");
  recycle(reopened, reopened.books[0]);
  reopened.trash[0].recycledAt = -1;
  assert.throws(() => decode(JSON.stringify(reopened)), /回收站/);
});
test("外链封面不触网，坏图和异常回收站拒收", () => {
  const data = initial();
  data.books[0].originalCover = "https://example.invalid/image";
  assert.equal(previewCover(data.books[0]), "");
  assert.throws(() => localCover(Uint8Array.of(1, 2)));
  data.trash.push({ position: 0, book: {} });
  assert.throws(() => decode(JSON.stringify(data)));
});

import { appendLibrary } from "../src/core/identity.ts";
test("清空书架后不把临时文稿当成旧版作品导出", () => {
  const lib = initial();
  recycle(lib, lib.books[0]);
  assert.throws(() => exportArchive(decode(JSON.stringify(lib))), /书架为空/);
});
test("合并同一批 ZIP 的两份快照后，回收站还原同伴，两个批次仍能分别往返", () => {
  const lib = initial();
  lib.books.push(book(2));
  const zip = exportArchive(lib);
  const left = importArchive(zip, "same").data;
  const right = decode(JSON.stringify(left));
  left.books[0].chapters[0].body = "主本";
  right.books[0].chapters[0].body = "副本";
  recycle(right, right.books[1]);
  appendLibrary(left, right);
  assert.notEqual(left.books[0].archive.batch, left.books[2].archive.batch);
  assert.equal(left.books[2].archive.batch, left.trash[0].book.archive.batch);
  const reopened = decode(JSON.stringify(left));
  bringBack(reopened, 0);
  for (const [batch, text] of [
    ["same", "主本"],
    [left.books[2].archive.batch, "副本"],
  ]) {
    reopened.index = reopened.books.findIndex((b) => b.archive.batch === batch);
    const out = importArchive(exportArchive(reopened, zip), "test").data;
    assert.equal(out.books.length, 2);
    assert.ok(out.books.some((b) => b.chapters[0].body === text));
  }
});
