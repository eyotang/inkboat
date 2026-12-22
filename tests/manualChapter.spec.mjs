import assert from "node:assert/strict";
import test from "node:test";
import { book, chapter } from "../src/core/library.ts";
import { appendChapter } from "../src/core/order.ts";
import { nextChapterTitle } from "../src/core/chapterNumber.ts";

test("续章取本卷最大章号的数字格式，跳过章名，不复制副标题", () => {
  for (const [titles, next] of [
    [[], "第1章"],
    [["序章", "未命名", "第0章"], "第4章"],
    [["第九章 霁月", "第4章", "番外"], "第十章"],
    [["第009章：相逢", "第九章"], "第10章"],
    [["第九章", "第9章"], "第十章"],
    [["第九章", "第11章风雨"], "第12章"],
    [["第十九章"], "第二十章"],
    [["第一百章"], "第一百零一章"],
    [["第一百零九章"], "第一百一十章"],
    [["第九百九十九章"], "第一千章"],
    [["第九千九百九十九章"], "第一万章"],
    [["第一万章"], "第一万零一章"],
    [["第3回", "别传 第9章", "第 三章"], "第4章"],
  ]) {
    assert.equal(nextChapterTitle(titles), next, JSON.stringify(titles));
  }
});

test("当前卷从中间章续建只追加到卷末，不拆章、不占用空章、不重排旧稿", () => {
  const b = book(1);
  b.volumeNames = ["首卷", "首卷", "尾卷"];
  b.chapters = [
    { ...chapter(1), volume: "首卷", body: "前文后文", history: ["前文"] },
    { ...chapter(7), volume: "首卷", title: "第七章　归墟" },
    { ...chapter(3), volume: "首卷" },
    { ...chapter(40), volume: "尾卷" },
  ];
  const before = b.chapters.slice(),
    data = JSON.stringify(before);
  assert.equal(appendChapter(b), true);
  assert.equal(b.index, 3);
  assert.deepEqual(b.chapters[3], {
    ...chapter(1),
    volume: "首卷",
    title: "第八章",
  });
  assert.equal(appendChapter(b), true);
  assert.equal(b.index, 4);
  assert.equal(b.chapters[4].title, "第九章");
  assert.deepEqual(b.volumeNames, ["首卷", "首卷", "尾卷"]);
  assert.equal(JSON.stringify(before), data);
  for (const [i, item] of before.entries())
    assert.equal(b.chapters[i < 3 ? i : i + 2], item);
});

test("点选空卷按目录顺序插入首章，失效卷名不能重建已删除的卷", () => {
  const b = book(1);
  b.volumeNames = ["卷甲", "卷乙", "卷丙", "卷丁"];
  b.chapters = [
    { ...chapter(6), volume: "卷甲" },
    { ...chapter(10), volume: "卷丁" },
  ];
  assert.equal(appendChapter(b, "卷丙"), true);
  assert.equal(b.index, 1);
  assert.equal(b.chapters[b.index].title, "第1章");
  assert.equal(appendChapter(b, "卷乙"), true);
  assert.equal(b.index, 1);
  assert.deepEqual(
    b.chapters.map((c) => c.volume),
    b.volumeNames,
  );
  const before = JSON.stringify(b);
  assert.equal(appendChapter(b, "已删除"), false);
  assert.equal(JSON.stringify(b), before);
});

test("无当前章时使用最后一卷，无卷空书保留可直接起笔的第一卷", () => {
  for (const names of [[], ["甲", "乙"]]) {
    const b = book(1);
    b.chapters = [];
    b.volumeNames = names;
    assert.equal(appendChapter(b), true);
    assert.equal(b.index, 0);
    assert.deepEqual(b.chapters, [
      { ...chapter(1), volume: names.at(-1) ?? "第一卷" },
    ]);
  }
});
