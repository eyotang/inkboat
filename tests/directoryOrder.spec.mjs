import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter, decode, initial } from "../src/core/library.ts";
import { nextVolumeTitle } from "../src/core/chapterNumber.ts";
import {
  moveInDirectory,
  sortDirectory,
  chapterCreated,
} from "../src/core/directoryOrder.ts";
import { reorder } from "../src/core/order.ts";

test("卷名自动递增，留空以中文编号，已有最高卷号采用原编号风格", () => {
  for (const [titles, next] of [
    [[], "第一卷"],
    [["雾夜", "楔子"], "第三卷"],
    [["第9卷 潮音", "第三卷"], "第10卷"],
    [["第九卷", "第9卷"], "第十卷"],
    [["第100章", "第三十卷"], "第三十一卷"],
  ]) {
    assert.equal(nextVolumeTitle(titles), next);
  }
});
function fixture() {
  const b = book(1);
  b.volumeNames = ["第三卷", "第三卷", "第一卷", "第二卷"];
  b.chapters = [
    {
      ...chapter(9),
      volume: "第三卷",
      body: "夜雨",
      formats: [null],
      history: ["雨"],
    },
    { ...chapter(4), volume: "第三卷", body: "余晖" },
    { ...chapter(10), volume: "第一卷" },
    { ...chapter(5), volume: "第一卷" },
  ];
  return b;
}
test("拖到目标卷首与目标章位置包含同卷下移、跨卷前插及移出最后一章", () => {
  const b = fixture(),
    old = b.chapters.slice();
  for (const [from, kind, to] of [
    [0, "chapter", 2],
    [1, "chapter", 3],
    [3, "volume", 1],
    [1, "volume", 2],
    [0, "volume", 2],
  ])
    assert.ok(moveInDirectory(b, from, kind, to));
  assert.equal(b.chapters[b.index], old[0]);
  assert.equal(old[0].history[0], "雨");
  assert.deepEqual(b.volumeNames, ["第三卷", "第三卷", "第一卷", "第二卷"]);
  assert.equal(b.chapters.filter((c) => c.volume === "第三卷").length, 0);
  assert.ok(reorder(b, "volume", 0, 2));
  assert.deepEqual(b.volumeNames, ["第一卷", "第二卷", "第三卷", "第三卷"]);
  assert.equal(b.chapters[b.index], old[0]);
});
test("排序按卷号和章号，未编号置后；旧稿按原创建时间，缺失时间稳定保序", () => {
  const b = fixture(),
    c = b.chapters[0];
  c.title = "第 九 章 风雨";
  b.chapters.push({ ...chapter(1), volume: "第一卷", title: "序" });
  assert.equal(sortDirectory(b, "current_title"), "");
  assert.equal(b.index, 1);
  assert.equal(b.chapters[2].title, "第10章");
  assert.equal(sortDirectory(b, "all_title"), "");
  assert.equal(b.chapters[2].title, "第5章");
  assert.equal(sortDirectory(b, "volume_title"), "");
  assert.deepEqual(b.volumeNames, ["第一卷", "第二卷", "第三卷", "第三卷"]);
  assert.equal(b.chapters[2].title, "序");
  assert.equal(b.chapters[b.index], c);
  c.legacy = {
    chapter: {
      payload: JSON.stringify({ createTime: "2024-01-15T00:00:00Z" }),
    },
  };
  b.chapters[3].created = Date.parse("2025-05-08T00:00:00Z");
  assert.equal(chapterCreated(c), Date.parse("2024-01-15T00:00:00Z"));
  assert.equal(sortDirectory(b, "current_create"), "");
  assert.equal(b.index, 3);
  assert.equal(
    chapterCreated({ ...c, legacy: { chapter: { payload: "{" } } }),
    0,
  );
});
test("非法落点、活动队列阻止排序，不改动正文、顺序、历史和计划", () => {
  const b = fixture(),
    c = b.chapters[0];
  c.step = { title: c.title, volume: c.volume, key: "" };
  const before = JSON.stringify(b);
  assert.ok(sortDirectory(b, "all_title"));
  assert.equal(moveInDirectory(b, 0, "volume", 1), false);
  assert.equal(moveInDirectory(b, 1, "volume", 10), false);
  assert.equal(moveInDirectory(b, -1, "chapter", 1), false);
  assert.equal(moveInDirectory(b, 2, "chapter", 2), false);
  assert.equal(JSON.stringify(b), before);
  const data = initial();
  data.books = [b];
  assert.equal(
    decode(JSON.stringify(data)).books[0].chapters[0].step.title,
    "第9章",
  );
});
