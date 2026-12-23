import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { previewFolder, recoveredBook } from "../src/exchange/folderRestore.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const load = (name) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", rev + ":src/" + name + ".ts"],
    { encoding: "utf8" },
  );
const part = (name, start, end) => {
  const text = load(name),
    i = text.indexOf(start),
    j = end ? text.indexOf(end, i + 1) : text.length;
  assert(i >= 0 && j > i);
  return text.slice(i, j);
};
const code =
  part("storage/local-library-utils", "const CN_DIGIT", "/**\n * 标题候选行") +
  part(
    "storage/local-backup-restore",
    "const folder =",
    "export async function scanBackupDirectory",
  );
const original = vm.runInNewContext(
  stripTypeScriptTypes(code.replaceAll("export ", "")) +
    "\nbuildBackupRestorePreview",
);
const shape = (books) =>
  books.map((b) => [
    b.id ?? b.sourceId,
    b.title,
    b.time ?? b.latestAt,
    b.reference,
    b.chapters.map((c) => [
      c.id ?? c.sourceId,
      c.volumeId,
      c.volume ?? c.volumeTitle,
      c.title,
      c.textContent,
      c.contentJson,
      c.time ?? c.backupAt,
      c.order || c.orderNo || null,
      c.volumeOrder || c.volumeOrderNo || null,
    ]),
  ]);
for (let mask = 0; mask < 512; mask++) {
  const files = [];
  for (let i = 1; i <= 12; i++) {
    const vol = 1 + (i % 2);
    const dir =
      "江南_-8/第" +
      vol +
      "卷_" +
      vol +
      "/第" +
      i +
      "章_" +
      i +
      "/20260101-103000";
    const data = {
      bookId: -8,
      volumeId: vol,
      chapterId: i,
      title: "第" + i + "章",
      textContent: "春",
      orderNo: mask & 1 ? 13 - i : 0,
      volumeOrderNo: mask & 2 ? 3 - vol : null,
      backupAt: mask & 4 ? i : null,
      contentJson: mask & 8 ? { type: "doc" } : null,
    };
    files.push(
      mask & 16 && i === 1
        ? { path: dir + ".txt", content: "夜" }
        : { path: dir + ".json", content: JSON.stringify(data) },
    );
    if (mask & 32)
      files.push({
        path: dir.replace("江南", "旧名") + ".json",
        content: JSON.stringify({ ...data, backupAt: 1, title: "旧章" }),
      });
  }
  if (mask & 64) files.reverse();
  if (mask & 128)
    files.push({
      path: "江南_-8/资料/20260202-120000.json",
      content: JSON.stringify({
        version: 1,
        bookId: -8,
        reference: { characters: [] },
      }),
    });
  if (mask & 256)
    files.push({
      path: "春日_3/卷_4/第十章_5/20260202-120000.txt",
      content: "江",
    });
  const scan = { files, warnings: [] };
  const a = original(scan),
    b = previewFolder(scan);
  assert.equal(
    JSON.stringify(shape(b.books)),
    JSON.stringify(shape(a.books)),
    String(mask),
  );
  assert.equal(b.warnings.length, a.warnings.length);
}
console.log(
  "PASS the reference implementation " +
    rev +
    " · 512 preview combinations, chapters, dates, layout, references, warning counts",
);
const files = Array.from({ length: 2100 }, (_, i) => ({
  path:
    "长篇_-1/第一卷_-2/第" +
    (2100 - i) +
    "章_" +
    (2100 - i) +
    "/20260101-140000.txt",
  content: "山".repeat(1000),
}));
const preview = previewFolder({ directory: "长篇_-1", files, warnings: [] });
assert.equal(preview.books[0].words, 2100000);
const data = initial();
for (let i = 0; i < 2; i++)
  appendLibrary(
    data,
    decode(
      JSON.stringify({ index: 0, books: [recoveredBook(preview.books[0])] }),
    ),
  );
const lib = decode(JSON.stringify(data));
const [a, b] = lib.books.slice(-2);
assert.notEqual(a.localBookId, b.localBookId);
for (const book of [a, b]) {
  assert.equal(book.chapters.length, 2100);
  book.chapters.forEach((ch, i) => {
    assert.equal(ch.title, "第" + (i + 1) + "章");
    assert.equal(ch.body, files[0].content);
  });
}
console.log(
  "PASS Node · 2100 reverse-order TXT chapters / 2100000 characters · two independent imports and library decode",
);
