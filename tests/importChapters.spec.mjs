import assert from "node:assert/strict";
import test from "node:test";
import {
  appendChapters,
  emptyImportShell,
} from "../src/core/importChapters.ts";
import { parseBookText } from "../src/core/bookTransfer.ts";
import { decodeBookBytes } from "../src/exchange/bookTransfer.ts";
import { chapter, decode, initial } from "../src/core/library.ts";
const source = () =>
  parseBookText("稿件.txt", "第二卷 海边\n第1章\n夜航🌊。\n第三卷\n第2章\n风")
    .book;
test("空书首卷沿用、跳过未选首卷、保留元数据，字数含标点和 UTF-16 双单元", () => {
  const d = initial(),
    b = d.books[0];
  b.name = "旧名";
  b.chapters.push({ ...chapter(2), created: 190 });
  const incoming = source();
  Object.assign(incoming.chapters[0], {
    legacy: { chapter: { id: 9 } },
    agentKey: 5,
    days: { 20260606: 100 },
  });
  const result = appendChapters(b, incoming, new Set([0, 1]));
  assert.deepEqual(result, {
    addedVolumes: 1,
    addedChapters: 2,
    addedWords: 6,
    totalWords: 6,
  });
  const saved = decode(JSON.stringify(d)).books[0];
  assert.equal(saved.name, "旧名");
  assert.deepEqual(saved.volumeNames, ["第二卷 海边", "第三卷"]);
  assert.equal(saved.chapters[0].agentKey, undefined);
  assert.equal(saved.chapters[0].legacy, undefined);
  assert.deepEqual(saved.chapters[0].days, {});
  const target = initial().books[0];
  appendChapters(target, source(), new Set([1]));
  assert.deepEqual(target.volumeNames, ["第三卷"]);
  assert.equal(target.chapters[0].body, "风");
});
test("看起来是空章的历史、书签、卷纲、身份、手写章名和格式都不能自动清除", () => {
  for (const patch of [
    { history: ["旧稿"] },
    { title: "后记" },
    { bookmark: 0 },
    { prosePlan: { summary: "提纲" } },
    { legacy: {} },
    { memoryKey: "chapter" },
    { rich: { type: "doc" } },
    { days: { a: 1 } },
    { body: "  " },
  ]) {
    const b = initial().books[0],
      c = b.chapters[0];
    Object.assign(c, patch);
    assert.equal(emptyImportShell(b), false);
    appendChapters(b, source(), new Set([1]));
    assert.equal(b.chapters[0], c);
    assert.equal(b.index, 1);
  }
});
test("手动合并到空卷时保留前后卷、重名章节和空白占位，未选章不改变目录", () => {
  const b = initial().books[0];
  b.volumeNames = ["第一卷", "中场", "结尾"];
  b.chapters.push({ ...chapter(2), volume: "结尾", body: "结尾" });
  const before = JSON.stringify(b);
  assert.throws(() => appendChapters(b, source(), new Set()), /请选择/);
  assert.equal(JSON.stringify(b), before);
  appendChapters(b, source(), new Set([0, 1]), "中场");
  assert.deepEqual(
    b.chapters.map((c) => c.volume),
    ["第一卷", "中场", "中场", "结尾"],
  );
  assert.equal(b.index, 1);
});
test("扉页与第一卷同名仍分两组预览，纯扉页不会被剥空，无 BOM 及旧换行保留内容", () => {
  const parsed = parseBookText(
    "旧稿.txt",
    "书名：海\n简介：夜\n\n第一卷\n第一章\n海",
  );
  assert.deepEqual(
    parsed.volumes.map((v) => [v.title, v.chapters[0].index]),
    [
      ["第一卷", 0],
      ["第一卷", 1],
    ],
  );
  assert.equal(parsed.book.name, "旧稿");
  assert.equal(
    parseBookText("旧稿.txt", "书名：海\n简介：夜\n\n", true, true).book
      .chapters[0].body,
    "书名：海\n简介：夜",
  );
  assert.equal(
    parseBookText("旧稿.txt", "第一卷\r\n第二卷").book.chapters[0].body,
    "第一卷\r\n第二卷",
  );
  assert.equal(
    decodeBookBytes(Buffer.from("Chapter 1\n北海", "utf16le"), true),
    "Chapter 1\n北海",
  );
  assert.equal(decodeBookBytes(Buffer.from("a\0"), true), "a");
});
