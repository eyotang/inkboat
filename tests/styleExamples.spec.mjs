import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { initial, chapter } from "../src/core/library.ts";
import { saveMaterial, emptyResource } from "../src/core/piResources.ts";
import { parseSkillFiles, validSkillFiles } from "../src/core/skills.ts";
import { readStyleCompanions } from "../src/core/skillFile.ts";
import {
  readStyleExamples,
  validateStyleExample,
  styleProfile,
} from "../src/core/styleExamples.ts";
const hash = (raw) => createHash("sha256").update(raw).digest("hex");
const read = (owner, args, resources = []) =>
  JSON.parse(readStyleExamples(owner, resources, args, hash));
const skill = "夜航";
const path = "references/examples.json";
const structure = "references/structure.json";
const sample = {
  id: "a",
  scene: "访客",
  text: "白帆进港。" + "白".repeat(214) + "🌊" + "篷布脱落。",
  chapterNo: 3,
  chapterTitle: "新客",
  startPara: 7,
  endPara: 9,
};
const modern = {
  source: {
    type: "reference",
    title: "渡口手记",
    scope: "前十章",
    chapters: [{ no: 10, title: "绝不自动透传未选章节" }],
  },
  version: 3,
  sceneKinds: ["访客", "进港", "无人"],
  samples: [
    sample,
    { ...sample, id: "b", text: "收了帆。", chapterNo: 4 },
    { ...sample, id: "c", scene: "进港", text: "开闸。" },
  ],
  cards: [
    {
      dimension: "环境",
      observation: "暗示地点",
      evidence: [{ chapterNo: 3, para: 7, quote: "白帆" }],
    },
    {
      dimension: "节奏",
      observation: "此章无关",
      evidence: [{ chapterNo: 4, quote: "帆" }],
    },
  ],
  taboos: [
    {
      name: "闪回",
      seen: true,
      contexts: "仅夜航时",
      examples: [{ chapterNo: 3, quote: "白帆" }],
    },
    { name: "排比", seen: false, examples: [] },
  ],
  calibration: { chapterNos: [5, 6], changed: 1, dropped: 0 },
  sourceNames: ["绝不自动透传人名"],
};
const fixtures = (profile = modern, book = {}) => {
  const owner = initial().books[0];
  owner.skills.push({
    name: skill,
    body: "技能说明不要外发",
    summary: "简介",
    enabled: true,
    files: [
      { path, content: JSON.stringify(profile) },
      { path: structure, content: JSON.stringify(book) },
      { path: "scripts/extra.cjs", content: "脚本不要外发" },
    ],
  });
  return owner;
};
test("第三版按场景轮换，预览复核固定原样，未声明的场景可见", () => {
  const owner = fixtures();
  const original = JSON.stringify(owner);
  const args = { skill, scene: "访客" };
  const one = read(owner, args);
  assert.equal(one.sample.id, "a");
  assert.equal(read(owner, { ...args }).sample.id, "b");
  assert.deepEqual(read(owner, args), one);
  assert.equal(read(owner, { skill, kinds: ["访客"] }).sample.id, "a");
  const other = read(owner, { skill, scene: "不存在" });
  assert.equal(other.unknownScene, "不存在");
  assert.deepEqual(other.availableScenes, ["访客", "进港"]);
  assert.equal(JSON.stringify(owner), original);
  assert.equal(read(fixtures(), { skill, scene: "访客" }).sample.id, "a");
});
test("检索只给摘要和出处，版本绑定两份原始文件，指定原文仅附所属章讲法和禁忌", () => {
  const owner = fixtures();
  const { files } = owner.skills[0];
  const summary = read(owner, { skill, query: "白帆进港" });
  assert.equal(summary.mode, "candidates");
  assert.equal(
    summary.version,
    hash(files[0].content + "\n" + files[1].content),
  );
  assert.equal(summary.candidates[0].id, "a");
  assert.equal(summary.source.title, "渡口手记");
  assert.equal(summary.source.scope, "前十章");
  assert.equal(summary.source.format, 3);
  assert.equal(Array.from(summary.candidates[0].summary).length, 220);
  assert.equal(summary.candidates[0].summary.endsWith("🌊"), true);
  assert.equal(summary.candidates[0].startPara, 7);
  assert.equal(summary.candidates[0].endPara, 9);
  assert(!JSON.stringify(summary).includes("篷布脱落"));
  assert.deepEqual(read(owner, { skill, query: "雪山" }).candidates, []);
  const args = { skill, sampleId: "a", version: summary.version };
  const selected = read(owner, args);
  assert.equal(selected.sample.text, sample.text);
  assert.equal(selected.sample.from, "第3章《新客》第 7–9 段");
  assert.equal(selected.cards.length, 1);
  assert.equal(selected.calibration, "第 5、6 章校准，改 1 条、删 0 条");
  assert.match(selected.cards[0], /暗示地点/);
  assert.match(selected.taboos[0], /闪回/);
  assert.doesNotMatch(
    JSON.stringify(selected),
    /不要外发|绝不自动透传|此章无关|排比/,
  );
  const only = read(owner, { ...args, includeGuidance: false });
  assert.equal(only.cards.length + only.taboos.length, 0);
  assert.equal(only.calibration, undefined);
  assert.throws(() => read(owner, { skill, sampleId: "a" }), /版本/);
  assert.throws(
    () => read(owner, { ...args, sampleId: "missing" }),
    /样本不存在/,
  );
  files[1].content = '{"updated":true}';
  assert.throws(() => read(owner, args), /样本库版本已变化/);
  files[1].content = "{}";
  files[0].content = files[0].content.replace("白帆", "黑帆");
  assert.throws(() => read(owner, args), /样本库版本已变化/);
});
test("第二版按功能交替取例、不重复，关联笔记、章长和结构提醒均可关闭", () => {
  const owner = fixtures(
    {
      version: 2,
      examples: [
        {
          id: "a",
          kind: "烟火气",
          text: "水开了。",
          source: { no: 5, title: "饭桌" },
          why: "动作落地",
        },
        { id: "b", kind: "烟火气", text: "倒茶。" },
        { id: "c", kind: "钩子", text: "有人在门外。" },
      ],
      notes: [
        { text: "选用动作细节", exampleIds: ["a"] },
        { kind: "近景", when: "对视时", exampleIds: ["b"] },
      ],
    },
    {
      averages: { chars: 1234 },
      book: { hooks: "章末留疑", pacing: "慢快相间" },
    },
  );
  const first = read(owner, {
    skill,
    kinds: ["烟火气", "钩子", "无"],
    limit: 2,
  });
  assert.deepEqual(
    first.examples.map((x) => x.id),
    ["a", "c"],
  );
  assert.deepEqual(first.unknownKinds, ["无"]);
  assert.equal(first.examples[0].from, "第5章《饭桌》");
  assert.deepEqual(first.notes, ["选用动作细节"]);
  assert.equal(first.chapterChars, 1234);
  assert.deepEqual(first.reminders, ["章末留疑", "慢快相间"]);
  const rest = read(owner, {
    skill,
    kinds: ["烟火气"],
    limit: 8,
    includeGuidance: false,
  });
  assert.deepEqual(
    rest.examples.map((x) => x.id),
    ["b", "a"],
  );
  assert.doesNotMatch(JSON.stringify(rest), /动作落地|对视时|近景|章末留疑/);
  assert.equal(rest.chapterChars, undefined);
  const query = read(owner, { skill, query: "动作落地" });
  const selected = read(owner, {
    skill,
    sampleId: query.candidates[0].id,
    version: query.version,
  });
  assert.equal(selected.examples[0].id, "a");
  assert.equal(selected.chapterChars, undefined);
  assert.deepEqual(selected.reminders, []);
});
test("作者仅公开本书明确标记且与当前稿一致的连续片段，不读未标记正文、设定、手改例和拆书稿", () => {
  const owner = fixtures(),
    c = owner.chapters[0];
  owner.notes = "设定不要外发";
  c.body = "正文不要外发\n明月\n松间\n末段不要外发";
  c.authorPassage = { text: "明月\n松间", stamp: hash(c.body) };
  c.editPairs = [{ before: "旧稿不要外发", after: "新稿不要外发" }];
  const next = chapter(2);
  next.body = "未选中不要外发";
  owner.chapters.push(next);
  const args = { skill: "本书范文" };
  const result = read(owner, args);
  assert.deepEqual([result.sample.startPara, result.sample.endPara], [2, 3]);
  assert.equal(result.sample.text, c.authorPassage.text);
  assert.doesNotMatch(JSON.stringify(result), /不要外发/);
  assert.throws(() => readStyleExamples(owner, [], args), /没有可用/);
  owner.studySource = true;
  assert.throws(() => read(owner, args), /没有可用/);
  owner.studySource = false;
  c.body += "改动";
  assert.throws(() => read(owner, args), /没有可用/);
  c.authorPassage = { text: "伪造", stamp: hash(c.body) };
  assert.throws(() => read(owner, args), /没有可用/);
});
function material(owner, id = "r1") {
  const blank = emptyResource();
  return saveMaterial(
    {
      ...blank,
      title: "叙事范文",
      kind: "style",
      scope: "book",
      bookId: String(owner.localBookId),
      tags: ["远景"],
      problem: "分段",
      content: "第一段\n\n潮起" + "岸".repeat(1797) + "🚢" + "最后一段",
      context: "私有前情",
      explanation: "收尾用动作",
      source: {
        ...blank.source,
        title: "手记",
        locator: "第3页",
        version: "初版",
        rights: "licensed",
        rightsNote: "供写作参考",
      },
    },
    undefined,
    owner.resourceScopeId,
    id,
  );
}
test("授权资料只读有效文风原文与出处，保留空行段号、字符偏移和来源版本", () => {
  const owner = fixtures();
  owner.resourceScopeId = "current";
  const row = material(owner);
  const a = read(owner, { skill: "叙事范文", query: "潮起" }, [row]);
  assert.equal(a.source.kind, "resource");
  assert.equal(a.source.origin.locator, "第3页");
  assert.equal(a.candidates[0].id, "p3");
  const args = { skill: "resource/r1", sampleId: "p3", version: a.version };
  const b = read(owner, args, [row]);
  assert.equal(Array.from(b.sample.text).length, 1800);
  assert(b.sample.text.endsWith("🚢"));
  assert.match(b.sample.from, /第 3 段，第 1–1800 字/);
  assert.deepEqual(b.cards, ["收尾用动作"]);
  assert.doesNotMatch(JSON.stringify(b), /私有前情|最后一段/);
  const tail = read(
    owner,
    { ...args, sampleId: "p3-1801", includeGuidance: false },
    [row],
  );
  assert.equal(tail.sample.text, "最后一段");
  assert.equal(tail.cards.length, 0);
  row.current.version++;
  assert.throws(() => read(owner, args, [row]), /版本已变化/);
});
test("资源校验不放宽书籍编号和绑定、停用、授权、类别、重名和公共验证要求", () => {
  const owner = fixtures();
  owner.resourceScopeId = "current";
  const args = { skill: "叙事范文" };
  const row = material(owner);
  const blocked = (entry) =>
    assert.throws(() => read(owner, args, [entry]), /没有可用/);
  for (const partial of [
    { kind: "case" },
    { enabled: false },
    { scope: "public" },
    { bookId: "2" },
    { source: { ...row.current.source, rights: "link_only" } },
    { status: "not_recommended" },
  ])
    blocked({ ...row, current: { ...row.current, ...partial } });
  blocked({ ...row, binding: "another" });
  blocked({ ...row, binding: undefined });
  assert.throws(
    () => read(owner, args, [row, material(owner, "r2")]),
    /没有可用/,
  );
  const same = material(owner);
  same.current.title = skill;
  owner.skills[0].enabled = false;
  assert.throws(() => read(owner, { skill }, [same]), /没有可用/);
  assert.throws(
    () =>
      read(owner, { skill: "resource/r1" }, [{ ...row, binding: "another" }]),
    /没有可用/,
  );
});
test("拒绝越界参数、重复编号、畸形段号、危险路径和大附件，脚本仅作为静态文本保存", () => {
  for (const bad of [
    { bookId: 2 },
    { path: "SKILL.md" },
    { query: "" },
    { query: "x".repeat(1001) },
    { scene: [] },
    { sampleId: "a" },
    { limit: 0 },
    { limit: 1.1 },
    { limit: 9 },
    { includeGuidance: "yes" },
    { kinds: [""] },
    { kinds: ["a", 42] },
    { kinds: "a" },
  ])
    assert.throws(() => validateStyleExample({ skill, ...bad }));
  for (const raw of [
    "{",
    "{}",
    JSON.stringify({ samples: [sample, sample] }),
    JSON.stringify({ samples: [{ ...sample, startPara: 20 }] }),
  ])
    assert.throws(() => styleProfile([{ path, content: raw }]));
  const script = {
    path: "scripts/test.js",
    content: 'throw new Error("never execute")',
  };
  assert.deepEqual(parseSkillFiles([{ ...script, path: "scripts\\test.js" }]), [
    script,
  ]);
  for (const bad of [
    "/reference/a",
    "scripts/sh.sh",
    "../outside",
    "references/../outside",
    "assets//a",
    "assets/a\0b",
    "references/a:b",
    "scripts/./a.cjs",
  ])
    assert.throws(() => parseSkillFiles([{ path: bad, content: "a" }]));
  assert(!validSkillFiles([script, { ...script, path: "scripts/TEST.js" }]));
  assert(!validSkillFiles([{ path, content: "海".repeat(700000) }]));
  assert(
    !validSkillFiles(
      Array.from({ length: 11 }, (_, i) => ({
        path: "assets/" + i,
        content: "a".repeat(2 * 1024 * 1024),
      })),
    ),
  );
});
test("文件夹只读取主技能旁的数据，忽略其他目录和脚本，拒绝重复文件与超限空句柄", async () => {
  const visits = [];
  const row = (relativePath, content = "") => ({
    relativePath,
    size: content.length,
    file: {
      async text() {
        visits.push(relativePath);
        return content;
      },
    },
  });
  const primary = row("root/SKILL.md"),
    data = row("root/" + path, JSON.stringify(modern)),
    layout = row("root/" + structure, "{}");
  const chosen = await readStyleCompanions([
    primary,
    data,
    layout,
    row("outside/" + path),
    row("root/../" + path),
    row("root/scripts/a.js"),
  ]);
  assert.deepEqual(visits, [data.relativePath, layout.relativePath]);
  assert.deepEqual(
    chosen.map((x) => x.path),
    [path, structure],
  );
  assert.deepEqual(await readStyleCompanions([primary, layout]), []);
  await assert.rejects(
    () =>
      readStyleCompanions([
        primary,
        data,
        { ...data, relativePath: data.relativePath.toUpperCase() },
      ]),
    /同名/,
  );
  await assert.rejects(
    () => readStyleCompanions([primary, { ...data, file: null }]),
    /无法读取/,
  );
  await assert.rejects(
    () => readStyleCompanions([primary, { ...data, size: 2097153 }]),
    /超过/,
  );
});
