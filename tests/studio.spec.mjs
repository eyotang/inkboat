import test from "node:test";
import assert from "node:assert/strict";
import { breakdown, dialogue } from "../src/core/studio.ts";
test("题头、引言、换行、同名章节分段后原文逐字一致，无章回保持单章", () => {
  for (const [raw, n] of [
    ["前言\r\n第一章 春\r\n甲\r\n第一章 春\r\n乙", 3],
    ["第一回\n正文\n第２章\n尾", 2],
    ["无章题", 1],
  ]) {
    const b = breakdown("例.txt", raw);
    assert.equal(b.chapters.length, n);
    assert.equal(b.chapters.map((c) => c.body).join(""), raw);
  }
  assert.throws(() => breakdown("empty.txt", " "));
});
test("对话只包含指定线程最近六轮，按时间正序", () => {
  const runs = Array.from({ length: 10 }, (_, n) => ({
    turn: { thread: n === 1 ? "b" : "a", question: String(n) },
    output: String(n),
  }));
  assert.deepEqual(
    JSON.parse(dialogue(runs, "a", "问")).最近对话.map((x) => x.提问),
    ["6", "5", "4", "3", "2", "0"],
  );
});
