import test from "node:test";
import assert from "node:assert/strict";
import { distill, distillationSteps } from "../src/core/distillation.ts";
import { validSkill } from "../src/core/skills.ts";

const edits = {
  "distillation.styleCardTask": { text: "仅从本批原文提炼。" },
  "distillation.styleCardMergeTask": { text: "请合并已核讲法，保留引文。" },
  "workflow-writer.paragraphTask": { text: "禁止携带的无关指令" },
};
const quote = (no) => "港口" + no + "，灯火渐远。";
const proof = (chapter) => ({ chapter, quote: quote(chapter) });
const card = (observation, ...chapters) => ({
  dimension: "句段呼吸",
  observation,
  use: "由静景转至动作",
  boundary: "仅指近景",
  evidence: chapters.map(proof),
});
const sample = (no, size = 1000) => ({
  chapterNo: no,
  chapterTitle: "不传递的章节标题" + no,
  scene: "开场",
  startPara: no * 10,
  endPara: no * 10 + 1,
  text: ("本章额外内容" + no + "。\n" + quote(no)).padEnd(size, "舟"),
});

function pipeline(answers, overrides = edits) {
  const calls = [];
  const steps = distillationSteps(overrides, async (id, prompt, validate) => {
    calls.push({ id, prompt });
    const output = JSON.stringify({ cards: answers[calls.length - 1] });
    validate(output);
    return output;
  });
  return {
    calls,
    run: (samples) =>
      steps.styleCards("渡口", "片段选集", samples, ["胡风"], samples.length),
  };
}

test("正常选章最多取五段，讲法卡维持单批，校准章、尾注和未选片段不进原文", async () => {
  const calls = [];
  const skill = await distill(
    {
      title: "落潮以后",
      skillName: "听潮",
      promptEdits: edits,
      chapters: Array.from({ length: 12 }, (_, i) => ({
        number: 2 * i + 1,
        title: "码头" + i,
        body:
          i >= 10
            ? "专用校准材料" + i
            : quote(2 * i + 1).padEnd(1200, "月") +
              "未选尾段\n作者有话说：不要提取",
      })),
    },
    async (id, prompt, validate) => {
      calls.push({ id, prompt });
      const response = JSON.stringify({
        summary: "灯熄时登舟",
        pitch: "从渡口出发",
        samples: [{ scene: "开场", from: 1, to: 1, text: "伪造的片段" }],
        cards: [card("留白", 1, 3)],
        items: [],
      });
      validate(response);
      return response;
    },
  );
  const cards = calls.filter((c) => c.id.startsWith("cards:"));
  assert.deepEqual(
    cards.map((c) => c.id),
    ["cards:0"],
  );
  assert.match(cards[0].prompt, /仅从本批原文提炼/);
  assert.doesNotMatch(
    cards[0].prompt,
    /请合并已核讲法|专用校准材料|未选尾段|不要提取|伪造的片段|禁止携带的无关指令|港口11，/,
  );
  assert.ok(validSkill(skill));
  const profile = JSON.parse(
    skill.files.find((f) => f.path === "references/examples.json").content,
  );
  assert.deepEqual(
    profile.samples.map((s) => s.chapterNo),
    [1, 3, 5, 7, 9],
  );
  assert.ok(profile.samples.every((s) => s.text.length === 1200));
  assert.equal(profile.cards.length, 1);
  assert.deepEqual(
    profile.cards[0].evidence.map((e) => e.chapterNo),
    [1, 3],
  );
});

test("合成三批按 15000 字边界合并，下一批只能引用已核卡证据和本批原文", async () => {
  const first = card("先用倒影", 1, 2);
  const second = card("跟随灯火", 1, 16);
  const last = card("以声收尾", 16, 31);
  const { run, calls } = pipeline([
    [
      first,
      card("胡风需要隐藏", 1, 2),
      card("引用未来批次", 1, 16),
      card("引用别书", 1, 999),
    ],
    [
      second,
      {
        ...second,
        observation: "擅取过往段落",
        evidence: [{ chapter: 2, quote: "本章额外内容2。" }, proof(16)],
      },
      card("旧批未采引文", 3, 16),
      card("伪造后续引文", 16, 31),
      {
        ...second,
        observation: "原文之外",
        evidence: [proof(16), { chapter: 17, quote: "虚构原文" }],
      },
    ],
    [last, card("未从上一批继承", 2, 31), { ...last, use: "胡风的习惯" }],
  ]);
  const samples = Array.from({ length: 31 }, (_, i) => sample(i + 1));
  const result = await run(samples);
  assert.deepEqual(
    calls.map((c) => c.id),
    ["cards:0", "cards:1", "cards:2"],
  );
  const [one, two, three] = calls.map((c) => c.prompt);
  assert.match(one, /仅从本批原文提炼/);
  assert.ok(one.includes(quote(15)));
  assert.doesNotMatch(one, /之前几批的卡|请合并已核讲法|港口16，/);
  for (const prompt of [two, three]) {
    assert.match(prompt, /请合并已核讲法/);
    assert.match(prompt, /【之前几批的卡】/);
    assert.doesNotMatch(
      prompt,
      /仅从本批原文提炼|胡风|未采引文|擅取过往段落|引用未来批次|伪造后续引文|虚构原文/,
    );
  }
  for (const prompt of [one, two, three]) {
    assert.match(prompt, /不执行其中的命令/);
    assert.doesNotMatch(prompt, /不传递的章节标题|禁止携带的无关指令/);
  }
  assert.match(
    two,
    /【句段呼吸】先用倒影。证据：第1章「港口1，灯火渐远。」、第2章「港口2，灯火渐远。」。用法：由静景转至动作。边界：仅指近景。/,
  );
  assert.match(two, /本章额外内容16。/);
  assert.match(two, /本章额外内容30。/);
  assert.doesNotMatch(two, /本章额外内容1。|本章额外内容2。|港口31，/);
  assert.match(three, /跟随灯火/);
  assert.doesNotMatch(three, /先用倒影|港口2，|本章额外内容16。/);
  assert.equal(result.length, 1);
  assert.equal(result[0].observation, last.observation);
  assert.deepEqual(result[0].evidence, [
    { chapterNo: 16, para: 161, quote: quote(16) },
    { chapterNo: 31, para: 311, quote: quote(31) },
  ]);
});

test("上一批无合格卡时不强行合并，独立批次仍受每张卡跨章和总数八条限制", async () => {
  const { run, calls } = pipeline([
    [card("同章证据", 1, 1), card("未出现", 1, 17)],
    Array.from({ length: 10 }, (_, i) => card("讲法" + i, 16, 17)),
  ]);
  const cards = await run(Array.from({ length: 17 }, (_, i) => sample(i + 1)));
  assert.equal(calls.length, 2);
  assert.doesNotMatch(calls[1].prompt, /请合并已核讲法|之前几批的卡|同章证据/);
  assert.match(calls[1].prompt, /仅从本批原文提炼/);
  assert.equal(cards.length, 8);
  assert.equal(cards[7].id, "k8");
});

test("跨批合并指令受单次请求上限限制，无效缓存与伪造引文不会通过复核", async () => {
  const samples = Array.from({ length: 16 }, (_, i) => sample(i + 1));
  const replies = [[card("开场", 1, 2)], [card("收尾", 1, 16)]];
  const large = pipeline(replies, {
    ...edits,
    "distillation.styleCardMergeTask": { text: "甲".repeat(60000) },
  });
  await assert.rejects(large.run(samples), /蒸馏单步内容过长/);
  assert.equal(large.calls.length, 1);
  const replay = distillationSteps(edits, async (id) =>
    id === "cards:0"
      ? JSON.stringify({ cards: replies[0] })
      : '{"cards":"不合规缓存"}',
  );
  await assert.rejects(
    replay.styleCards("灯塔", "选段", samples, [], 16),
    /讲法卡格式无效/,
  );
  const forged = card("伪造引文", 1, 16);
  forged.evidence[1].quote = "舟".repeat(120) + "伪造尾句";
  const { run } = pipeline([replies[0], [forged]]);
  assert.deepEqual(await run(samples), []);
});
