import { test } from "node:test";
import assert from "node:assert/strict";
import { chapter, book } from "../src/core/library.ts";
import {
  directoryGroups,
  directoryParts,
  directoryTitle,
} from "../src/core/directorySearch.ts";

test("只读目录标题，卷命中保留空卷和全部子章，章命中返回原始卷章下标", () => {
  const b = book(1);
  b.volumeNames = ["前传", "空卷", "第2卷"];
  b.chapters = ["序章", "灯塔", "旧船"].map((title, i) => ({
    ...chapter(i + 1),
    title,
    volume: i ? "第2卷" : "前传",
    get body() {
      throw Error("筛章不应扫描正文");
    },
  }));
  assert.deepEqual(directoryGroups(b, " 灯塔 "), [
    { name: "第2卷", index: 2, rows: [1], match: false },
  ]);
  assert.deepEqual(
    directoryGroups(b, "卷").map((v) => v.rows),
    [[], [1, 2]],
  );
  assert.deepEqual(
    directoryGroups(b, "   ").map((v) => v.rows),
    [[0], [], [1, 2]],
  );
  assert.deepEqual(directoryGroups(b, "灯塔。"), []);
});
test("旧目录补充序号不改名，原有章、节、回和未命名章节保留显示语义", () => {
  const row = {
    ...chapter(1),
    title: " 归来 ",
    legacy: { chapter: { sortNo: 12 } },
  };
  assert.equal(directoryTitle(row), "第12章 归来");
  assert.equal(row.title, " 归来 ");
  for (const title of ["第一回", "第1节 归来", "第两百章 灯塔"])
    assert.equal(directoryTitle({ ...row, title }), title);
  assert.equal(directoryTitle({ ...chapter(1), title: " " }), "未命名章节");
  assert.equal(directoryTitle({ ...row, title: "" }), "第12章 未命名章节");
  assert.deepEqual(
    directoryGroups({ ...book(1), chapters: [row] }, "第12章 归").map(
      (g) => g.rows,
    ),
    [[0]],
  );
});
test("高亮保留大小写、相邻命中、标点和原始文本", () => {
  assert.deepEqual(directoryParts("A.bA.B a*b", " a.b "), [
    "",
    "A.b",
    "",
    "A.B",
    " a*b",
  ]);
  for (const keyword of [
    "[",
    "*",
    "$",
    "\\",
    "<img>",
    "&",
    "()",
    "^",
    "|",
    "?",
    "+",
    "🛶",
  ])
    assert.deepEqual(directoryParts("前" + keyword + "后", keyword), [
      "前",
      keyword,
      "后",
    ]);
  assert.deepEqual(directoryParts("第一章", " "), ["第一章"]);
});
