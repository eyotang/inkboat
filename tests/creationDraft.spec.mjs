import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyCreationDraft,
  creationFields,
  creationPreview,
  creationSummary,
  parseCreationDraft,
  validCreationDraft,
} from "../src/core/creationDraft.ts";
import {
  book,
  chapter,
  decode,
  initial,
  volumeOrder,
} from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { bookTools, parseCall } from "../src/core/bookTools.ts";

const name = "save_creation_draft";
const request = (fields = { title: "海岸线" }) => ({ entity: "book", fields });
const proposal = () => parseCreationDraft(request());
const reload = (data) => decode(JSON.stringify(data));
const record = (creation) => ({
  time: 1,
  task: "写作对话",
  model: "模拟",
  output: creationSummary(creation),
  applied: false,
  turn: { thread: "本机", question: "策划一本书", creation },
});

test("建书与资料共用入口，缺省项保持空白，审阅按照砚舟顺序显示", () => {
  const schema = bookTools.find((t) => t.function.name === name).function
    .parameters;
  assert.deepEqual(creationFields.fields.required, ["title"]);
  assert.deepEqual(schema.required, ["entity", "fields"]);
  assert.ok(schema.properties.entity.enum.includes("book"));
  assert.ok(schema.properties.entity.enum.includes("volume"));
  assert.equal(schema.properties.fields.additionalProperties, false);
  assert.equal(schema.properties.fields.properties.tags.maxItems, 200);
  const args = {
    ...request({ name: "  海岸线  ", styleSkillId: "" }),
    targetId: null,
    reason: "为作者起名",
  };
  const before = structuredClone(args);
  const draft = parseCreationDraft(parseCall("a", name, args).args);
  assert.deepEqual(args, before);
  assert.deepEqual(draft, proposal());
  assert.deepEqual(draft.fields, {
    title: "海岸线",
    intro: "",
    category: "",
    tags: [],
    platform: "",
    perspective: "",
    voice: "",
    audience: "",
  });
  assert.equal(
    creationSummary(draft),
    "创建《海岸线》，同时建立「第一卷」和空白「第1章」。",
  );
  const rows = creationPreview(draft);
  assert.deepEqual(
    rows.map((r) => r.label),
    [
      "书名",
      "简介",
      "分类",
      "标签",
      "目标平台",
      "叙事视角",
      "叙述口吻",
      "目标读者",
    ],
  );
  assert.deepEqual(
    rows.map((r) => r.value),
    ["海岸线", "", "", "", "", "", "", ""],
  );
});

test("禁止改旧书、伪造回执、未知参数和不能核实的技能编号", () => {
  const volume = { entity: "volume", fields: { title: "旧卷" } };
  assert.throws(() => parseCreationDraft(volume));
  assert.deepEqual(parseCall("v", name, volume).args, volume);
  for (const bad of [
    { ...request(), targetId: "-3" },
    { ...request(), draftId: "draft-1-2-new", draftRevision: 1 },
    { ...request(), appliedBookId: 2 },
    { ...request(), declined: false },
    { ...request(), reason: 42 },
    ...[
      null,
      [],
      {},
      { title: "  " },
      { title: null },
      { title: "两\n行" },
      { title: "甲", name: "乙" },
      { title: "甲", intro: 5 },
      { title: "甲", tags: "诗歌" },
      { title: "甲", tags: ["日常", 2] },
      { title: "甲", tags: Array(201).fill("标签") },
      { title: "甲", tags: ["海".repeat(667)] },
      { title: "甲", voice: "口吻\0" },
      { title: "甲", platform: "a".repeat(150001) },
      { title: "甲", styleSkillId: "不可用" },
      { title: "甲", globalInstruction: "额外指令" },
      JSON.parse('{"title":"甲","__proto__":{"category":"外部"}}'),
    ].map(request),
  ]) {
    assert.throws(() => parseCreationDraft(bad));
    assert.throws(() => parseCall("c", name, bad));
  }
  const tags = Array(200).fill("春");
  tags[0] = "🌊".repeat(500);
  const draft = parseCreationDraft(request({ title: "甲", tags }));
  tags.length = 0;
  assert.equal(draft.fields.tags.length, 200);
  assert.ok(validCreationDraft(draft));
});

test("采纳新书创建独立的第一卷和空白首章，回收站与同名作品都保留", () => {
  const data = initial(),
    source = data.books[0];
  source.name = "海岸线";
  source.notes = "旧书设定";
  source.chapters[0].body = "旧正文";
  source.agentContext.记忆 = "旧书私有记忆";
  source.skills.push({
    name: "旧书技能",
    summary: "原始",
    body: "仅此书",
    enabled: true,
  });
  data.trash.push({ position: 1, book: { ...book(2), localBookId: 8 } });
  const fields = {
    title: source.name,
    intro: "序\n海风",
    category: "冒险",
    tags: ["远航", "旅途"],
    platform: "番茄小说",
    perspective: "第一人称",
    voice: "简洁有力",
    audience: "喜欢航海的读者",
  };
  const draft = parseCreationDraft(request(fields));
  const run = record(draft);
  source.runs.push(run);
  assert.equal(creationPreview(draft)[3].value, "远航、旅途");
  assert.equal(data.books.length, 1);
  const item = applyCreationDraft(data, draft, book, 123);
  run.applied = true;
  assert.equal(item, data.books[data.index]);
  assert.equal(data.index, 1);
  assert.equal(item.name, source.name);
  assert.equal(item.localBookId, 9);
  assert.equal(draft.appliedBookId, item.localBookId);
  assert.deepEqual(volumeOrder(item), ["第一卷"]);
  assert.deepEqual(item.chapters, [chapter(1)]);
  assert.equal(item.notes, "");
  assert.deepEqual(item.agentContext, book(1).agentContext);
  assert.deepEqual(item.runs, []);
  assert.deepEqual(item.skills, []);
  assert.equal(source.chapters[0].body, "旧正文");
  assert.equal(data.trash[0].book.localBookId, 8);
  const { title, audience, ...rest } = fields;
  assert.deepEqual(item.profile, {
    ...rest,
    audience: "pub",
    audienceText: audience,
    created: 123,
    updated: 123,
  });
  assert.notEqual(item.profile.tags, draft.fields.tags);
  const restored = reload(data);
  assert.deepEqual(restored.books[1].profile, item.profile);
  assert.deepEqual(restored.books[0].runs[0].turn.creation, draft);
  const before = structuredClone(data);
  assert.throws(() => applyCreationDraft(data, draft, book, 124));
  assert.deepEqual(data, before);
});

test("拒绝和无效采纳不写入书库，打开书库时只允许规范候选", () => {
  const partial = proposal();
  delete partial.fields.intro;
  const badDrafts = [
    null,
    partial,
    { ...proposal(), declined: 1 },
    { ...proposal(), appliedBookId: 0 },
    { ...proposal(), declined: true, appliedBookId: 8 },
    { ...proposal(), targetId: null },
    request({ ...proposal().fields, name: "海岸线" }),
    request({ ...proposal().fields, title: " 海岸线 " }),
    request({ ...proposal().fields, tags: [123] }),
  ];
  for (const invalid of badDrafts) {
    const data = initial();
    data.books[0].runs.push({
      ...record(proposal()),
      turn: { thread: "t", question: "q", creation: invalid },
    });
    assert.equal(validCreationDraft(invalid), false);
    assert.throws(() => reload(data));
  }
  const data = initial(),
    draft = proposal();
  const snapshot = structuredClone(data);
  assert.throws(() => applyCreationDraft(data, draft, book, -1));
  assert.equal(draft.appliedBookId, undefined);
  draft.declined = true;
  assert.ok(validCreationDraft(draft));
  assert.throws(() => applyCreationDraft(data, draft, book, 123));
  assert.deepEqual(data, snapshot);
});

test("书库合并重排候选回执，不能指到目标库中碰巧同号的作品", () => {
  const src = initial(),
    dst = initial();
  const run = record(
    parseCreationDraft(request({ title: "海岸线", audience: "女频" })),
  );
  src.books[0].runs.push(run);
  const item = applyCreationDraft(src, run.turn.creation, book, 10);
  run.applied = true;
  assert.equal(item.profile.audience, "female");
  assert.equal(item.profile.audienceText, "女频");
  dst.books.push({ ...book(2), localBookId: item.localBookId });
  appendLibrary(dst, reload(src));
  const restored = reload(dst);
  const linked = restored.books[2].runs[0].turn.creation.appliedBookId;
  assert.equal(linked, restored.books[3].localBookId);
  assert.notEqual(linked, item.localBookId);
});
