import test from "node:test";
import assert from "node:assert/strict";
import { initial, book, decode } from "../src/core/library.ts";
import {
  recycle,
  bringBack,
  localCover,
  previewCover,
  groupName,
} from "../src/core/catalog.ts";
import { exportArchive, importArchive } from "../archive.ts";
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
  assert.equal(recycle(copy, copy.books[0]), false);
  const reopened = decode(JSON.stringify(copy));
  bringBack(reopened, 0);
  assert.deepEqual(reopened, JSON.parse(before));
  reopened.books[0].groupOverride = "续篇";
  reopened.books[0].coverOverride = "";
  const again = importArchive(exportArchive(reopened, source), "second").data;
  assert.equal(groupName(again.books[0]), "续篇");
  assert.equal(previewCover(again.books[0]), "");
});
test("外链封面不触网，坏图和异常回收站拒收", () => {
  const data = initial();
  data.books[0].originalCover = "https://example.invalid/image";
  assert.equal(previewCover(data.books[0]), "");
  assert.throws(() => localCover(Uint8Array.of(1, 2)));
  data.trash.push({ position: 0, book: {} });
  assert.throws(() => decode(JSON.stringify(data)));
});
