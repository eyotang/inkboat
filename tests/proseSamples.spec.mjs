import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, chapter, book, decode } from "../src/core/library.ts";
import { digest } from "../src/exchange/archive.ts";
import {
  clearLearning,
  markAdoption,
  recordHandEdit,
  replacements,
  personalPassages,
  rankPairs,
  sampleOptions,
} from "../src/core/proseSamples.ts";
const stamp = (s) => digest(new TextEncoder().encode(s));
function sample() {
  const b = book(1),
    c = b.chapters[0];
  c.body = "灯火照亮码头";
  b.learnEdits = true;
  const r = {
    time: 12,
    applied: true,
    output: c.body,
    revision: { verbatim: false },
    turn: {},
  };
  b.runs.push(r);
  const type = (text, input = "key") => {
    recordHandEdit(b, c, text, input, stamp);
    c.body = text;
  };
  return { b, c, r, type };
}
test("只记录明确的同一段替换，拒绝粘贴、重复、跨段重排、过短和超长文本", () => {
  for (const [from, to] of [
    ["开头", "开篇"],
    ["灯火照亮码头", "光"],
    ["灯火照亮码头\n灯火照亮码头", "江边\n岸上"],
    ["甲乙丙丁\n港口灯火", "港口灯火\n甲乙丙丁"],
    ["云".repeat(601), "海上"],
    ["港口灯火", "海上\n另一行"],
  ]) {
    assert.deepEqual(replacements(from, to), []);
  }
  const { b, c, r, type } = sample();
  markAdoption(b, c, r, stamp);
  type("粘贴的段落", "paste");
  type("粘贴的段落加字");
  assert.equal(c.editPairs, undefined);
  assert.equal(c.editOrigin, undefined);
});
test("学习仅限开启时采纳的纯模型候选，关闭时清除回收站来源，重新开启不追溯", () => {
  for (const change of [
    ({ b }) => (b.learnEdits = false),
    ({ r }) => (r.turn.draftEdit = { manual: true }),
    ({ r }) => (r.revision.verbatim = true),
    ({ r }) => (r.applied = false),
  ]) {
    const s = sample();
    change(s);
    markAdoption(s.b, s.c, s.r, stamp);
    s.b.learnEdits = true;
    s.type("灯火照亮港口");
    assert.equal(s.c.editPairs, undefined);
  }
  const { b, c, r, type } = sample();
  markAdoption(b, c, r, stamp);
  type("火光照亮码头");
  type("火光照亮南边的码头");
  assert.equal(c.editPairs.length, 1);
  assert.equal(c.editPairs[0].before, r.output);
  assert.equal(c.editPairs[0].after, c.body);
  const removed = structuredClone(c);
  type(r.output);
  assert.deepEqual(c.editPairs, []);
  clearLearning(b, [removed]);
  assert.equal(removed.editPairs, undefined);
  assert.equal(removed.editOrigin, undefined);
  assert.equal(c.body, r.output);
  b.learnEdits = true;
  type("火光照亮港口");
  assert.equal(c.editPairs, undefined);
});
test("意外改稿不再追踪；排序看实际删改的相邻字并去重", () => {
  const { b, c, r, type } = sample();
  markAdoption(b, c, r, stamp);
  c.body = "未经核准改动";
  type("未经核准改动后");
  assert.equal(c.editOrigin, undefined);
  const a = { before: "港口灯火", after: "港口星光", updatedAt: 1 };
  const z = { before: "江岸星光", after: "江岸月色", updatedAt: 8 };
  assert.deepEqual(rankPairs([z, a, a], "港口的灯火"), [a, z]);
});
test("只引用正式书中本人确认且未改动的段落，公共资源须同分类、授权且人工推荐", () => {
  const data = initial(),
    b = data.books[0],
    another = book(2);
  b.profile = { category: "仙侠" };
  another.sampleKey = "other";
  const c = another.chapters[0];
  c.body = "城外灯火";
  c.authorPassage = { text: "灯火", stamp: stamp(c.body) };
  const approved = {
    id: "R",
    scope: "public",
    kind: "style",
    tags: ["仙侠"],
    content: "范文",
    title: "月色",
    enabled: true,
    status: "recommended",
    source: { rights: "original" },
    materialVersion: 3,
    review: { materialVersion: 3 },
    evaluations: [
      { materialVersion: 3, conclusion: "supports", hasFactIssues: false },
    ],
  };
  const resources = [
    approved,
    ...[
      { enabled: false },
      { scope: "book" },
      { kind: "case" },
      { status: "pending_review" },
      { source: { rights: "link_only" } },
      { tags: ["都市"] },
      { materialVersion: 4 },
    ].map((x) => ({ ...approved, ...x })),
  ];
  assert.deepEqual(
    sampleOptions(b, [b, another], resources).map((o) => o.value),
    ["book/other", "resource/R"],
  );
  assert.deepEqual(personalPassages(another, stamp), ["灯火"]);
  c.body += "。";
  assert.deepEqual(personalPassages(another, stamp), []);
  another.studySource = true;
  assert.deepEqual(sampleOptions(b, [b, another], []), []);
});
test("损坏的编辑来源与范文内容拒绝载入", () => {
  for (const c of [
    { editPairs: null },
    { editOrigin: { time: 1, stamp: "bad" } },
    { authorPassage: { text: "", stamp: "0".repeat(64) } },
  ]) {
    const data = initial();
    data.books[0].chapters.push({ ...chapter(2), ...c });
    assert.throws(() => decode(JSON.stringify(data)));
  }
});
