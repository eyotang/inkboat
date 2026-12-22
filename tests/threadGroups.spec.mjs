import assert from "node:assert/strict";
import { test } from "node:test";
import { initial, decode } from "../src/core/library.ts";
import { threadSearch, validThreadGroup } from "../src/core/threadGroups.ts";
test("空组及折叠保留，非法分组名、重复目录、损坏字段拒绝还原", () => {
  const lib = initial();
  assert.equal(decode(JSON.stringify(lib)).books[0].threadGroups, undefined);
  const groups = [{ name: "海边", collapsed: true }, { name: "人物" }];
  lib.books[0].threadGroups = groups;
  assert.deepEqual(decode(JSON.stringify(lib)).books[0].threadGroups, groups);
  for (const bad of ["", "  ", "组\n名", "隐\0藏", "名".repeat(41), 8]) {
    assert.equal(validThreadGroup(bad), false);
    lib.books[0].threadGroups = [{ name: bad }];
    assert.throws(() => decode(JSON.stringify(lib)));
  }
  for (const bad of [
    [...groups, groups[0]],
    [{ name: "人物", collapsed: 1 }],
    [null],
    null,
    {},
  ]) {
    lib.books[0].threadGroups = bad;
    assert.throws(() => decode(JSON.stringify(lib)));
  }
});
test("搜索保留每个对话的命中轮次，标题优先，再按置顶排序；内容只显示局部摘要", () => {
  const row = (thread, question, output, extra = {}) => ({
    turn: { thread, question, ...extra },
    output,
  });
  const rows = [
    row("a", "新消息", "未命中"),
    row("a", "第一轮", "前".repeat(100) + "Sea" + "后".repeat(100), {
      group: "灵感",
    }),
    row("b", "问题", "", { decisions: ["SEA"], pinned: true }),
    row("c", "问题", "", { title: "红海 Sea" }),
    row("d", "Sea", "", { group: "灵感" }),
    row("d", "老问题", "Sea"),
  ];
  const hits = threadSearch(rows, " sea ", "");
  assert.deepEqual(
    hits.map((hit) => hit.field),
    ["标题", "确认", "回复", "提问"],
  );
  assert.equal(hits[2].run, rows[1]);
  assert.equal(
    hits[2].excerpt,
    "…" + "前".repeat(22) + "Sea" + "后".repeat(42) + "…",
  );
  assert.equal(threadSearch(rows, "sea", "灵感").length, 2);
  assert.equal(threadSearch(rows, "无结果", "").length, 0);
});
