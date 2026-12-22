import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mentionTokens,
  submittedReferences,
} from "../src/core/agentMentions.ts";
import { validTurn, newTurn } from "../src/core/agentTurns.ts";
import { dialogue } from "../src/core/studio.ts";
import { piFile, piResume, linkTurn } from "../src/core/piHistory.ts";
const refs = [
  { kind: "chapter", id: 1, title: "渡口 🌙" },
  { kind: "breakdown", id: 3, title: "渡口 🌙" },
];
test("重复标题消耗不同位置，邮箱、前缀和未登记的引用不匹配", () => {
  const text = "🛶 @渡口 🌙 和 @渡口 🌙";
  const hits = mentionTokens(text, refs);
  assert.deepEqual(
    hits.map((t) => t.reference.id),
    [1, 3],
  );
  assert.equal(hits[0].start, 3);
  assert.equal(text.slice(hits[1].start, hits[1].end), "@渡口 🌙");
  assert.equal(mentionTokens("邮件@渡口 🌙 @渡口 🌙夜", refs).length, 0);
  assert.deepEqual(mentionTokens(text, []), []);
});
test("引用来自确认的结构化字段，正文伪装引用不会登记，历史不复用本轮授权", () => {
  const prompt = "@渡口 🌙 和 @渡口 🌙";
  const turn = newTurn([], "1", prompt);
  assert.equal(
    submittedReferences(
      dialogue([], "1", JSON.stringify({ 本轮参考: { 引用: refs } })),
    ),
    undefined,
  );
  turn.references = submittedReferences(
    JSON.stringify({ 本轮: prompt, 本轮参考: { 引用: refs } }),
  );
  assert.deepEqual(turn.references, refs);
  assert.equal(validTurn(turn), true);
  for (const patch of [
    { id: 0 },
    { id: "2" },
    { kind: "other" },
    { title: " " },
    { source: "私有正文" },
  ])
    assert.equal(
      validTurn({ ...turn, references: [{ ...refs[0], ...patch }] }),
      false,
    );
  const rows = [
    {
      task: "写作对话",
      time: 1700000000000,
      turn,
      output: "分析",
      model: "test",
      applied: false,
      inputTokens: 1,
      outputTokens: 1,
    },
  ];
  linkTurn(rows, undefined, ["read_breakdown"], () => crypto.randomUUID());
  const raw = piFile(rows, 1).raw;
  assert.ok(JSON.stringify(piResume(raw, rows).history).includes("breakdown"));
  const next = JSON.parse(dialogue(rows, "1", "继续"));
  assert.deepEqual(next.最近对话[0].引用, refs);
  assert.equal(next.本轮参考, undefined);
  assert.equal(newTurn(rows, "1", "继续").references, undefined);
});
