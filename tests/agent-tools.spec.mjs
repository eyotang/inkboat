import { maxToolSteps } from "../src/core/agentLimits.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, book, chapter, decode } from "../src/core/library.ts";
import { executeBookTool, parseCall } from "../src/core/bookTools.ts";
import { toolChat } from "../src/services/toolChat.ts";
import { suffix, placement, changed } from "../src/core/copilot.ts";

const owner = book(1);
owner.name = "甲";
owner.agentContext.记忆 = "月圆";
owner.agentContext.故事状态 = "启航";
owner.agentContext.技能指令 = "单独授权";
owner.chapters = Array.from({ length: 50 }, (_, i) => ({
  ...chapter(i + 1),
  body: "灯塔前的船" + (i + 1),
}));
const read = (name, args = {}) =>
  JSON.parse(executeBookTool(owner, [], parseCall("a1", name, args), 7));
test("目录翻页及最近四十章，读取携带版本", () => {
  assert.equal(read("list_chapters").目录[0].chapterId, "11");
  assert.equal(
    read("list_chapters", { fromChapter: 4 }).目录.at(-1).chapterId,
    "43",
  );
  const row = read("read_chapter", { chapterId: "19", purpose: "revision" });
  assert.equal(row.baseVersion, 7);
  assert.equal(row.正文, "灯塔前的船19");
  assert.equal(row.已截取, false);
});
test("章前检索返回章号与原文，限定范围且每次至多八处", () => {
  const terms = ["灯塔", "云"];
  assert.equal(read("search_chapters", { terms }).出处.length, 8);
  assert.deepEqual(
    read("search_chapters", {
      terms,
      chapterNos: [1, 3, 5, 6],
      chapterId: "5",
    }).出处.map((x) => x.chapterId),
    ["3", "1"],
  );
  assert.equal(
    read("search_chapters", { terms, chapterId: "1" }).出处.length,
    0,
  );
});
test("作品和手填记忆工具分开返回，不自动附带本书技能", () => {
  assert.deepEqual(read("read_memory"), { 记忆: "月圆", 故事状态: "启航" });
  assert.deepEqual(read("read_book"), { 作品: "甲", 设定: "", 章数: 50 });
});
test("拒绝无效章号、异常参数、直接请求写入", () => {
  for (const id of ["0", 0, 1, "1.0", " 1", "01", "51", null])
    assert.throws(() => read("read_chapter", { chapterId: id }));
  for (const terms of [[" "], [3], ["字".repeat(61)], Array(9).fill("风")])
    assert.throws(() => read("search_chapters", { terms }));
  assert.throws(() => read("read_memory", { bookId: 2 }));
  assert.throws(() =>
    read("save_draft", {
      chapterId: "1",
      baseVersion: 7,
      title: "改写",
      content: "覆盖",
    }),
  );
});
test("改稿目标标记不能重号", () => {
  const lib = initial();
  lib.books[0].chapters = [1, 2].map((i) => ({ ...chapter(i), agentKey: 1 }));
  assert.throws(() => decode(JSON.stringify(lib)), /改稿章节/);
});
const signal = new AbortController().signal;
const mock = (body) => async () => Response.json(body);
const step = { call: parseCall("c1", "read_book", {}), result: "{}" };
const one = {
  id: "c1",
  type: "function",
  function: { name: "read_book", arguments: "{}" },
};
const request = (items, steps = []) =>
  toolChat(
    "[v1] local",
    "作者要求",
    steps,
    signal,
    mock({
      choices: [
        { finish_reason: "tool_calls", message: { tool_calls: items } },
      ],
    }),
  );
test("兼容接口拒绝并行调用、重复标识、错误参数与超过上限的调用", async () => {
  await assert.rejects(request([one, one]));
  await assert.rejects(request([one], [step]));
  await assert.rejects(
    request([{ ...one, function: { ...one.function, arguments: "null" } }]),
  );
  await assert.rejects(
    request([{ ...one, id: "new" }], Array(maxToolSteps).fill(step)),
  );
});
test("原生流结束标志异常或使用云模型时不接受结果", async () => {
  for (const done of [false, undefined, 1])
    await assert.rejects(
      toolChat(
        "local",
        "a",
        [],
        signal,
        mock({ done, message: { content: "残片" } }),
      ),
    );
  let called = false;
  await assert.rejects(
    toolChat("[v1] model-cloud", "a", [], signal, () => {
      called = true;
    }),
  );
  assert.equal(called, false);
});
test("停笔上下文只取章尾，不切半个代理对，变化不足不触发", () => {
  assert.equal(suffix("首段🚢" + "海".repeat(259)), "海".repeat(259));
  assert.equal(suffix("灯".repeat(520)).length, 260);
  assert.equal(changed("前文", "前文" + "灯".repeat(11)), false);
  assert.equal(changed("前文", "前文" + "灯".repeat(12)), true);
});
test("灰字在右边界转行，超出窗口不显示，最多取二十字", () => {
  const at = { x: 199, y: 0, height: 32 };
  const rect = { width: 200, height: 100 };
  const row = placement(at, rect, 18, "明天再走。\n隐藏");
  assert.equal(row.text, "明天再走。");
  assert.equal(row.y, 32);
  assert.equal(row.x, 0);
  const native = { x: 195, y: 6, height: 22 };
  const wrapped = placement(native, rect, 19, "雾里传来一声汽笛。", 34);
  assert.equal(wrapped.y, 40);
  assert.equal(wrapped.height, 22);
  assert.equal(
    placement(native, { width: 200, height: 58 }, 19, "雨", 34),
    undefined,
  );
  assert.equal(placement({ ...at, y: 67 }, rect, 18, "明天再走。"), undefined);
  assert.equal(
    placement(at, { ...rect, width: 900 }, 18, "灯".repeat(30)).text.length,
    20,
  );
  assert.equal(
    placement({ ...at, x: 0 }, { width: 62, height: 32 }, 18, "风👩‍🚀船").text,
    "风",
  );
});
