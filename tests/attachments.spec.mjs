import test from "node:test";
import assert from "node:assert/strict";
import { book, initial } from "../src/core/library.ts";
import { createHash } from "node:crypto";
import { parseAttachment } from "../src/core/attachmentChapters.ts";
import {
  attachmentHint,
  readAttachments,
  validateAttachment,
  attachmentLimit,
} from "../src/core/attachments.ts";
import { parseCall } from "../src/core/bookTools.ts";
import {
  readAttachment,
  readBreakdown,
  validateBreakdown,
  validateReparse,
} from "../src/core/readBreakdown.ts";
import { attachmentStore } from "../src/persistence/piAttachments.ts";
import { documentText } from "../src/exchange/documents.ts";
import { zipSync as pack } from "../vendor/codec.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const scope = {
  bookId: 1,
  thread: "本书第一轮",
  key: "22222222-2222-4222-8222-222222222222",
  binding: "ebbd0c64-4b9b-47f0-aa12-123400001234",
};
const file = {
  id,
  filename: "《夜航》（校对版）.txt",
  text: "书页\n第一卷\n第一章 登船\n不应外发\n第二章 雨声\n正文二",
  headingStyle: "auto",
  revision: 1,
};
const row = (text, headingStyle = "auto") =>
  parseAttachment({ ...file, text, headingStyle });
const encode = (x) => new TextEncoder().encode(x);

test("按原版自动、编号、Markdown 分章，前言独立、空章跳过，超长章保留且允许反复重识别", () => {
  const orig = structuredClone(file);
  const { book: b, view } = parseAttachment(file);
  assert.equal(b.name, "夜航");
  assert.equal(view.chapterCount, 2);
  assert.deepEqual(
    b.chapters.map((c) => [c.title, c.body]),
    [
      ["第一章 登船", "不应外发"],
      ["第二章 雨声", "正文二"],
    ],
  );
  assert.equal(b.chapters[0].volume, "第一卷");
  assert.deepEqual(file, orig);
  const text =
    "前".repeat(1550) +
    "\r\n1. 早晨\r\n阴\r\n2、夜\r\n3 雨\r\n" +
    "涨".repeat(45100) +
    "\r\n## 新城\n第一天\n### 故人\n第二天";
  const numbered = row(text, "numbered");
  assert.deepEqual(
    numbered.book.chapters.map((c) => c.title),
    ["开篇", "1. 早晨", "3 雨"],
  );
  assert.match(numbered.view.notes.join(""), /跳过/);
  assert.ok(numbered.book.chapters[2].body.length > 45100);
  const md = row(text, "markdown");
  assert.deepEqual(
    md.book.chapters.map((c) => c.title),
    ["开篇", "新城", "故人"],
  );
  assert.equal(md.book.chapters.at(-1).body, "第二天");
  const prose = "雨".repeat(4999) + "🌠" + "后".repeat(2000);
  const { book: plain } = row(prose);
  assert.equal(plain.chapters.length, 2);
  assert.equal(plain.chapters.map((c) => c.body).join(""), prose);
  assert.ok(plain.chapters.every((c) => !/[\uD800-\uDBFF]$/.test(c.body)));
  assert.throws(() => row("第一章\n第二章\n"));
});
test("会话提示不含原文和目录。正文按明确本章请求逐页提供，无附件编号不回退到普通项目", () => {
  const { book: b, view } = row(
    Array.from(
      { length: 101 },
      (_, i) =>
        "第" +
        (i + 1) +
        "章 港口\n" +
        (i ? "未公开" : "秘".repeat(9999) + "🌌末"),
    ).join("\n"),
  );
  const hint = attachmentHint(view);
  assert.match(hint, new RegExp(id));
  assert.doesNotMatch(hint, /未公开|第一章|港口|秘|revision|bookId/);
  const query = (args) =>
    JSON.parse(readAttachment(b, view, { attachmentId: id, ...args }));
  const first = query({});
  assert.equal(first.totalChapters, 101);
  assert.equal(first.chapters.length, 100);
  assert.equal(first.nextCatalogOffset, 100);
  assert.equal(
    query({ catalogOffset: first.nextCatalogOffset }).chapters[0].sortNo,
    101,
  );
  assert.doesNotMatch(JSON.stringify(first), /未公开|秘/);
  assert.equal(query({ chapterId: "1" }).paragraphs, undefined);
  const page = query({ chapterNo: 1, includeSource: true });
  assert.ok(page.paragraphs[0].text.endsWith("🌌"));
  assert.equal(
    query({ chapterNo: 1, includeSource: true, ...page.next }).paragraphs[0]
      .text,
    "末",
  );
  assert.throws(() => query({ attachmentId: scope.key }));
  assert.throws(() => query({ chapterNo: 102 }));
  const library = initial();
  const generic = book(1);
  generic.studySource = true;
  generic.localBookId = 2;
  library.books.push(generic);
  assert.throws(
    () => readBreakdown(library.books, library.books[0], { attachmentId: id }),
    /当前会话/,
  );
  const taskId = "research-" + id;
  assert.equal(
    validateBreakdown({ taskId, chapterNo: 1, includeSource: true }).chapter,
    1,
  );
  assert.throws(
    () => readBreakdown(library.books, library.books[0], { taskId }),
    /当前会话/,
  );
});
test("附件与公共项目、研究任务互斥，模型不能指定会话或文件路径", () => {
  const args = { attachmentId: id, headingStyle: "markdown" };
  assert.deepEqual(parseCall("r", "reparse_book_attachment", args).args, args);
  assert.deepEqual(validateReparse(args), args);
  for (const other of [
    { attachmentId: "2" },
    { attachmentId: "../tmp/a.txt" },
    { sessionId: "1" },
    { thread: "x" },
    { path: "/private/x" },
    { projectId: "2" },
    { taskId: "research-" + id },
  ]) {
    assert.throws(() => validateReparse({ ...args, ...other }));
    assert.throws(() => validateBreakdown({ attachmentId: id, ...other }));
  }
  assert.throws(() => validateReparse({ ...args, headingStyle: "random" }));
  assert.throws(() =>
    validateBreakdown({ attachmentId: id, includeSource: true }),
  );
  for (const bad of [
    { filename: "/private/book.txt" },
    { filename: "a.jpg" },
    { revision: 0 },
    { text: " " },
    { text: "\0" },
    { id: "abc" },
  ])
    assert.throws(() => validateAttachment({ ...file, ...bad }));
});
test("DOCX 提取转换后的原始文本，以备选择其他方式重识别", () => {
  const bytes = pack({
    "word/document.xml": encode(
      "<w:body><w:p><w:r><w:t>## 开始</w:t></w:r></w:p><w:p><w:r><w:t>第二行</w:t></w:r></w:p></w:body>",
    ),
  });
  const converted = documentText("资料.docx", bytes, attachmentLimit);
  assert.equal(converted, "## 开始\n第二行");
  assert.equal(row(converted, "markdown").book.chapters[0].body, "第二行");
});
function fake(native) {
  const values = new Map(),
    folders = [];
  const disk = {
    dataDir: native ? "/模拟应用" : null,
    storage: {
      getItem: async (name) => values.get(name) ?? null,
      setItem: async (name, text) => values.set(name, text),
      removeItem: async (name) => values.delete(name),
    },
    fingerprint: (value) => createHash("sha256").update(value).digest("hex"),
    ensureDirectory: async (name) => folders.push(name),
    atomic: async (name, text) => values.set(name, text),
    readText: async (name) => {
      if (values.has(name)) return values.get(name);
      throw Object.assign(Error(), { code: "ENOENT" });
    },
  };
  return { values, disk, folders };
}
for (const native of [false, true])
  test(
    (native ? "独立文件" : "便携模式") +
      "按作品和会话隔离，拒绝并发覆盖、伪造、同编号重用，删除原文",
    async () => {
      const { values, disk } = fake(native);
      const first = attachmentStore(disk, scope);
      assert.deepEqual(await first.load(), []);
      await first.save([file], () => true);
      const [name] = values.keys();
      assert.ok(name.includes(scope.key));
      assert.ok(!name.includes(file.filename));
      const raw = values.get(name);
      for (const property of [
        { bookId: 2 },
        { thread: "其他" },
        { binding: id },
        { key: id },
      ])
        assert.throws(() => readAttachments(raw, { ...scope, ...property }));
      assert.throws(() =>
        readAttachments(
          JSON.stringify({ ...scope, version: 1, files: [file, file] }),
          scope,
        ),
      );
      const other = attachmentStore(disk, scope);
      assert.deepEqual(await other.load(), [file]);
      await assert.rejects(first.save([], () => false));
      assert.equal(values.get(name), raw);
      await other.save(
        [{ ...file, revision: 2, headingStyle: "numbered" }],
        () => true,
      );
      await assert.rejects(first.save([], () => true));
      assert.equal((await first.load())[0].revision, 2);
      await first.save([], () => true);
      assert.deepEqual(await first.load(), []);
      assert.doesNotMatch([...values.values()].join(""), /不应外发|校对版/);
      assert.throws(() =>
        attachmentStore(disk, { ...scope, key: "../unsafe" }),
      );
    },
  );
