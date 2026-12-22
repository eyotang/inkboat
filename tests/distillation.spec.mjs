import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { distill } from "../src/core/distillation.ts";
import { splitWindows, stripTrailer } from "../src/core/distillationSource.ts";
import { initial } from "../src/core/library.ts";
import { validSkill } from "../src/core/skills.ts";
import { readStyleExamples } from "../src/core/styleExamples.ts";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const row = (number, body) => ({ number, title: "港口" + number, body });
const fixture = (chapters, edits = {}) => ({
  title: "灯下手记",
  skillName: "港口短句",
  projectId: 71,
  chapters,
  ...edits,
});
const basic = {
  summary: "灯塔熄灭以后，值守人重新点灯。",
  pitch: "夜航故事",
  cards: [],
  items: [],
};
const file = (skill, key) =>
  JSON.parse(
    skill.files.find((f) => f.path === "references/" + key + ".json").content,
  );
function model(response = () => basic) {
  const calls = [];
  const complete = async (id, prompt, validate) => {
    calls.push({ id, prompt });
    const raw = JSON.stringify(response(id, prompt));
    validate(raw);
    return raw;
  };
  return { complete, calls };
}
const body = (n) =>
  "水面泛起第" +
  n +
  "道光。\n\n江行举高旧船灯。" +
  "听见水拍在木船边。".repeat(60) +
  "\n他转过身。";
const sampleInput = () =>
  fixture(
    Array.from({ length: 10 }, (_, i) =>
      row(
        i + 1,
        i < 8 ? body(i + 1) : "校准专用内容" + i + "——仅供检查，不参加取样。",
      ),
    ).reverse(),
  );
const card = {
  dimension: "句段呼吸",
  observation: "先写动作再听声音",
  use: "以短动词开启新段",
  boundary: "仅限近景",
  evidence: [
    { chapter: 1, quote: "江行举高旧船灯。 " },
    { chapter: 2, quote: "江行举高旧船灯。" },
  ],
};
function reply(id) {
  if (id.startsWith("read:"))
    return {
      summary: basic.summary,
      opening: "从水面开始",
      ending: { kind: "悬念句", para: 3, note: "停在动作上" },
      characters: [{ name: "江行", role: "主角" }],
      samples: [
        { scene: "开场", from: 1, to: 2, text: "模型返回的伪造原文" },
        { scene: "动作", from: 2, to: 2 },
        { scene: "虚假", from: 7, to: 9 },
      ],
      beats: [
        { kind: "反杀", from: 2, to: 2, strength: 8 },
        { kind: "反杀", from: 400, to: 600 },
      ],
    };
  if (id.startsWith("book:"))
    return {
      pitch: basic.pitch,
      rules: { appeal: "用声音引起悬念", unit: "照搬江行的故事" },
      pacing: "次章接住动作",
    };
  if (id.startsWith("cards:"))
    return {
      cards: [
        card,
        { ...card, dimension: "情绪呈现" },
        { ...card, observation: "江行照搬参考书" },
        {
          ...card,
          evidence: [
            ...card.evidence,
            { chapter: 1, quote: "模型凭空捏造证据" },
          ],
        },
        { ...card, evidence: [card.evidence[0], card.evidence[0]] },
        { ...card, dimension: "超出目录" },
        {
          ...card,
          evidence: [...card.evidence, { chapter: 9, quote: "校准专用内容" }],
        },
      ],
    };
  if (id === "calibration:root")
    return {
      items: [
        {
          id: "k1",
          verdict: "revise",
          reason: "增加场景限定",
          card: { boundary: "仅适合静夜", evidence: [{ quote: "替换证据" }] },
        },
        { id: "k2", verdict: "drop", reason: "证据不足" },
      ],
    };
  if (id === "taboos:read")
    return {
      items: [
        { id: "t5", seen: true, quote: "江行举高旧船灯。" },
        { id: "t25", seen: true, quote: "示例不在样本里" },
      ],
    };
  return { items: [] };
}

test("十章末尾二章只作校准，合并后保留原证据与修改记录，技能可按版本取回真实段落", async () => {
  const input = sampleInput(),
    original = JSON.stringify(input),
    { complete, calls } = model(reply);
  const skill = await distill(input, complete);
  assert(validSkill(skill));
  assert.equal(JSON.stringify(input), original);
  assert.equal(skill.files.length, 6);
  assert(skill.files.every((f) => f.path.startsWith("references/")));
  assert.deepEqual(
    calls.filter((c) => c.id.startsWith("read:")).map((c) => c.id),
    Array.from({ length: 8 }, (_, i) => "read:" + (i + 1) + ":0"),
  );
  assert.equal(calls.at(-1).id, "calibration:root");
  assert.match(calls.at(-1).prompt, /校准专用内容8/);
  for (const call of calls.slice(0, -1))
    assert.doesNotMatch(call.prompt, /校准专用内容|港口10/);
  assert.doesNotMatch(
    calls.find((s) => s.id === "book:0").prompt,
    /水拍在木船边/,
  );
  assert.doesNotMatch(
    JSON.stringify(skill),
    /校准专用内容|模型凭空捏造证据|替换证据|模型返回的伪造原文|示例不在样本里|照搬江行/,
  );
  assert.doesNotMatch(skill.body, /江行/);
  assert.match(skill.body, /用声音引起悬念/);
  const profile = file(skill, "examples"),
    evidence = file(skill, "evidence"),
    structure = file(skill, "structure");
  assert.equal(profile.source.projectId, 71);
  assert.deepEqual(profile.source.calibration, [9, 10]);
  assert.deepEqual(profile.calibration, {
    chapterNos: [9, 10],
    changed: 1,
    dropped: 1,
  });
  assert.equal(profile.cards.length, 1);
  assert.equal(profile.cards[0].boundary, "仅适合静夜");
  assert.equal(profile.cards[0].evidence[0].para, 2);
  assert.equal(evidence.calibration.cardsBefore.length, 2);
  assert.equal(evidence.calibration.cardsAfter.length, 1);
  assert.deepEqual(
    evidence.calibration.cardsAfter[0].evidence,
    evidence.calibration.cardsBefore[0].evidence,
  );
  assert.equal(
    evidence.calibration.tabooDiff.find((x) => x.id === "t2").rangePer1k,
    0,
  );
  assert.equal(evidence.taboos.find((x) => x.id === "t5").examples[0].para, 2);
  assert.equal(evidence.taboos.find((x) => x.id === "t25").seen, false);
  assert.equal(Object.keys(evidence.fingerprint).length, 15);
  assert.equal(structure.cards.length, 8);
  assert.deepEqual(structure.hooks, { 悬念句: 8 });
  assert.equal(structure.cards[0].beats.length, 1);
  assert.equal(structure.cards[0].beats[0].strength, 5);
  assert.equal(profile.samples.length, 5);
  assert.equal(new Set(profile.samples.map((s) => s.chapterNo)).size, 5);
  assert.deepEqual(new Set(profile.sceneKinds), new Set(["开场", "动作"]));
  for (const s of profile.samples)
    assert.equal(
      s.text,
      body(s.chapterNo)
        .split(/\n+/)
        .slice(s.startPara - 1, s.endPara)
        .join("\n"),
    );
  const owner = initial().books[0];
  owner.skills.push(JSON.parse(JSON.stringify(skill)));
  const read = (args) =>
    JSON.parse(
      readStyleExamples(owner, [], { skill: skill.name, ...args }, hash),
    );
  const result = read({ query: "水面泛起" });
  const selected = read({
    sampleId: result.candidates[0].id,
    version: result.version,
  });
  assert.equal(selected.sample.text, profile.samples[0].text);
  assert.match(selected.sample.from, /第1章《港口1》第 1–2 段/);
  assert.match(selected.cards[0], /仅适合静夜/);
  assert.match(selected.calibration, /第 9、10 章/);
});
test("单章不足五百字保留实际样本，证据允许同一章，移除章末留言和分隔符", async () => {
  const source = fixture([
    row(7, "“收到。”\n值守人抬手。\n灯熄了。\n——\n【作者有话说】这里不要传"),
  ]);
  const { complete, calls } = model((id) =>
    id.startsWith("cards:")
      ? {
          cards: [
            { ...card, evidence: [{ chapter: 7, quote: "人抬手。灯熄了。" }] },
          ],
        }
      : basic,
  );
  const skill = await distill(source, complete);
  assert.doesNotMatch(JSON.stringify([skill, calls]), /这里不要传/);
  const profile = file(skill, "examples");
  assert.equal(profile.calibration, null);
  assert.equal(profile.samples[0].text, "“收到。”\n值守人抬手。\n灯熄了。");
  assert.equal(profile.cards[0].evidence[0].quote, "人抬手。\n灯熄了。");
  assert.equal(profile.cards[0].evidence[0].para, 2);
  assert.equal(file(skill, "evidence").fingerprint.dialogueRatio > 0, true);
  assert.deepEqual(stripTrailer(["作者的话", "一句", "两句", "三句"]), [
    "作者的话",
    "一句",
    "两句",
    "三句",
  ]);
});
test("超长单段按 Unicode 边界切窗，章首章尾按实际顺序合并，采样不越界", async () => {
  const first = "甲".repeat(11999) + "🌊" + "乙".repeat(120);
  const lines = [first, "换段。", "最后的灯灭了。"];
  const windows = splitWindows(lines);
  assert.equal(windows.length, 2);
  assert.equal(windows[0].text, "[1] " + "甲".repeat(11999));
  assert.match(windows[1].text, /^\[1\] 🌊/);
  assert.match(windows[1].text, /\[3\] 最后的灯灭了/);
  const { complete, calls } = model((id) =>
    id.startsWith("read:")
      ? {
          summary: id,
          opening: id,
          ending: { kind: "反转句", para: 3 },
          samples: [{ scene: "开场", from: 1, to: 200 }],
        }
      : basic,
  );
  const skill = await distill(fixture([row(2, lines.join("\n"))]), complete);
  const [record] = file(skill, "structure").cards;
  assert.equal(record.opening, "read:2:0");
  assert.match(record.summary, /read:2:1/);
  assert.equal(record.ending.para, 3);
  assert.equal(record.ending.text, lines[2]);
  const [sample] = file(skill, "examples").samples;
  assert.equal(sample.text, "甲".repeat(1200));
  assert.equal(sample.endPara, 1);
  assert.equal(calls.filter((c) => c.id.startsWith("read:")).length, 2);
});
test("超过 40 章分批归纳，间隔章节保留真实编号，禁用校准不扣除章节", async () => {
  const { complete, calls } = model();
  const input = fixture(
    Array.from({ length: 41 }, (_, i) =>
      row(i + 1 + (i > 9 ? 1 : 0), "第" + i + "盏灯亮了。"),
    ),
    { calibration: 0 },
  );
  const result = await distill(input, complete);
  assert.deepEqual(
    calls.filter((c) => c.id.startsWith("book:")).map((c) => c.id),
    ["book:0", "book:1", "book:root"],
  );
  const profile = file(result, "examples");
  assert.equal(profile.calibration, null);
  assert.equal(profile.source.chapters.length, 41);
  assert.equal(profile.source.scope, "第 1—10 章、第 12—42 章");
  assert(!calls.some((c) => c.id === "read:11:0"));
});
test("禁忌程序计数仅限命中位置和章尾三段，情境不能覆盖统计", async () => {
  const text =
    "才刚刚开始。\n不是为了自己，而是为了她。\n没有水，没有油。\n灯灭了。\n才刚刚开始。";
  const { complete } = model((id) =>
    id === "taboos:context"
      ? { items: [{ id: "t1", contexts: "用来辩解", hits: 99 }] }
      : basic,
  );
  const skill = await distill(fixture([row(1, text)]), complete);
  const taboos = file(skill, "evidence").taboos;
  const flip = taboos.find((t) => t.id === "t1"),
    tail = taboos.find((t) => t.id === "t4");
  assert.equal(flip.hits, 1);
  assert.equal(flip.examples[0].para, 2);
  assert.equal(flip.contexts, "用来辩解");
  assert.equal(tail.hits, 1);
  assert.equal(tail.examples[0].para, 5);
  assert.equal(taboos.find((t) => t.id === "t10").hits, 1);
});
test("提示词覆盖只读取蒸馏场景，用户新增字面检索符按原文计数", async () => {
  const input = fixture([row(4, "a.b  aXb" + "海".repeat(600))], {
    promptEdits: {
      "distillation.cardTask": { text: "专看灯影" },
      "distillation.sceneKinds": { text: "雨夜：海港场景" },
      "distillation.tabooCatalog": { text: "英文点｜a.b｜程序｜照实数" },
      "writing.system": { text: "此提示词不在范围" },
    },
  });
  const { complete, calls } = model((id) =>
    id.startsWith("read:")
      ? { summary: "夜景", samples: [{ scene: "雨夜", from: 1, to: 1 }] }
      : basic,
  );
  const skill = await distill(input, complete);
  assert.match(calls[0].prompt, /专看灯影/);
  assert.doesNotMatch(JSON.stringify(calls), /此提示词不在范围/);
  assert.equal(file(skill, "examples").samples[0].scene, "雨夜");
  assert.equal(file(skill, "evidence").taboos[0].hits, 1);
  assert(!calls.some((c) => c.id === "taboos:read"));
});
test("暂停后按阶段和提示词指纹重用已核验记录，新结果和恢复生成内容一致", async () => {
  const input = sampleInput(),
    stored = new Map();
  let pause = true,
    requests = 0;
  async function resume(id, prompt, validate) {
    const key = id + hash(prompt);
    if (stored.has(key)) return stored.get(key);
    if (pause && id === "book:0") throw Error("暂停");
    const raw = JSON.stringify(reply(id));
    validate(raw);
    requests++;
    stored.set(key, raw);
    return raw;
  }
  await assert.rejects(() => distill(input, resume), /暂停/);
  assert.equal(requests, 8);
  pause = false;
  const skill = await distill(input, resume);
  const { complete, calls } = model(reply);
  assert.deepEqual(skill, await distill(input, complete));
  assert.equal(requests, calls.length);
  await assert.rejects(() => distill(input, async () => "{}"), /章卡/);
});
test("错误范围、空正文、非法路径与自定义正则均在模型调用前拒绝", async () => {
  const { complete, calls } = model();
  const base = fixture([row(1, "灯火")]);
  for (const bad of [
    { chapters: [] },
    { chapters: [row(1, "a"), row(1, "b")] },
    { chapters: [row(2, " ")] },
    { chapters: [row(0, "无效")] },
    { skillName: "../路径" },
    { calibration: -1 },
    { calibration: 6 },
    {
      promptEdits: {
        "distillation.tabooCatalog": { text: "错误｜re:(.*)+｜程序" },
      },
    },
  ])
    await assert.rejects(() => distill({ ...base, ...bad }, complete));
  assert.equal(calls.length, 0);
});
