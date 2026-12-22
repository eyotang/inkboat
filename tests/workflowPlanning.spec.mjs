import test from "node:test";
import assert from "node:assert/strict";
import { initial, chapter, decode } from "../src/core/library.ts";
import { readOutline, parseOutline } from "../src/core/planOutline.ts";
import { newPlan, planInput } from "../src/core/plans.ts";
import { blankLedger, ledgerIndex } from "../src/core/storyLedger.ts";
import { characters, previousContext } from "../src/core/workflowMaterials.ts";
import {
  workflowVolumes,
  workflowProsePlan,
  resolveVolumeWork,
  countRemainingChapters,
  planningRequest,
  parseChapterBatch,
  appendChapterBatch,
  chapterTargetWords,
  chapterBudget,
  beatsRequest,
  parseChapterBeats,
  chapterTemperature,
  chapterPrompt,
} from "../src/core/workflowPlanning.ts";

const outline = {
  titleOptions: [{ id: "sea", name: "远港" }],
  selectedTitleId: "sea",
  intro: "港口遇险",
  storyHook: "时间倒流",
  worldItems: ["灯塔", "潮汐"],
  volumes: [
    {
      id: "v1",
      title: "启程",
      summary: "寻找船长",
      chapterCount: 13,
      chapterCountMode: "dynamic",
      chapterRange: { min: 10, max: 16 },
      stages: [
        {
          title: "调查",
          goal: "查明身份",
          startState: "毫无线索",
          endState: "找到信件",
          mustHappen: ["见到证人"],
          forbidden: ["泄露真凶"],
          allowedNewElements: ["引路人"],
        },
      ],
    },
    {
      id: "v2",
      title: "归来",
      summary: "回港",
      chapterRange: { min: 1, max: 3 },
    },
  ],
  chapters: [{ volumeId: "v1", title: "渡口", summary: "取得通行证" }],
};
const plan = {
  ...newPlan("fixture"),
  step: 2,
  idea: "航海笔记",
  sellingPoint: "灯塔谜题",
  chapterTargetWords: "2400字",
  settings: "海岛王国",
  coreSetting: "月圆涨潮",
  characters: "船长",
  storylines: "送信",
  outline: JSON.stringify(outline),
};
function add(index, volume = "启程", body = "") {
  return {
    ...chapter(index),
    volume,
    body,
    title: "试写" + index,
    prosePlan: { summary: "概要" + index, expanded: false, detail: "" },
  };
}
function fixture() {
  const lib = initial(),
    book = lib.books[0];
  book.name = "远港";
  book.volumeNames = ["启程", "归来"];
  book.prosePlan = workflowProsePlan(plan);
  book.chapters = [add(1), add(2, "归来")];
  return { lib, book };
}
const batch = (count = 10) =>
  Array.from({ length: count }, (_, i) => ({
    title: "计划" + (i + 1),
    summary: "冲突" + (i + 1),
  }));
const roundtrip = (lib) => decode(JSON.stringify(lib));

test("原版多卷规划保留阶段、上下限、设定和创作参数，兼容手动旧章纲", () => {
  const { lib, book } = fixture();
  const input = planInput(plan);
  assert.match(input, /chapterRange/);
  assert.match(input, /第一卷开头/);
  assert.equal(parseOutline(plan.outline).name, "远港");
  assert.equal(readOutline(plan.outline).volumes[1].chapters.length, 0);
  assert.deepEqual(workflowVolumes(plan), book.prosePlan.volumes);
  assert.equal(book.prosePlan.storyHook, "时间倒流");
  assert.equal(book.prosePlan.volumes[0].stages[0].goal, "查明身份");
  assert.equal(book.prosePlan.volumes[1].chapterRange.max, 3);
  assert.deepEqual(book.prosePlan.worldItems, ["灯塔", "潮汐"]);
  assert.match(book.prosePlan.settings, /月圆涨潮/);
  assert.deepEqual(roundtrip(lib).books[0].prosePlan, book.prosePlan);
  assert.deepEqual(workflowVolumes({ ...plan, outline: "海风\n出航" }), [
    { title: "第一卷", summary: "" },
  ]);
  assert.throws(() => parseOutline("海风\n第一卷\n出航\n第二卷"), /添加章节/);
});

test("卷内优先顺序、已写占位章、显式重写与目录下限", () => {
  const { book } = fixture();
  const first = resolveVolumeWork(book);
  assert.equal(first.volume.title, "启程");
  assert.equal(first.targetCount, 13);
  assert.equal(first.pendingInVolume[0], book.chapters[0]);
  assert.equal(first.remainingAfter, 3);
  assert.equal(first.remaining, 16);
  assert.equal(first.count, 0);
  assert.throws(() => planningRequest(book, first), /已规划/);
  book.chapters[0].body = "已有正文";
  assert.equal(countRemainingChapters(book), 15);
  const custom = resolveVolumeWork(book, undefined, (c, index) => index === 0);
  assert.equal(custom.pendingInVolume[0], book.chapters[0]);
  assert.equal(custom.remaining, 15);
  book.prosePlan.volumes[0].chapterCount = 1;
  assert.equal(resolveVolumeWork(book).volume.title, "归来");
  book.chapters.push(
    add(3, "归来", "已有正文"),
    add(4, "归来", "已写"),
    add(5, "归来", "已写"),
  );
  const last = resolveVolumeWork(book);
  assert.equal(last.targetCount, 4);
  assert.equal(last.writtenInVolume, 3);
  assert.equal(last.remaining, 1);
  book.chapters[1].body = "已完成";
  assert.equal(resolveVolumeWork(book), null);
  assert.equal(countRemainingChapters(book), 0);
});

test("十章一批插在本卷末，保留选中章、跨重启续排、重试不重复", () => {
  const { lib, book } = fixture();
  const later = book.chapters[1];
  later.title = "不可带入后卷";
  later.prosePlan.summary = "后卷保密章纲";
  book.index = 1;
  book.chapters[0].body = "已写";
  const work = resolveVolumeWork(book);
  const request = planningRequest(book, work);
  assert.equal(request.start, 2);
  assert.equal(request.count, 10);
  assert.match(request.input, /第 2 章开始的 10 章/);
  assert.match(request.input, /见到证人/);
  assert.match(request.input, /禁止发生：泄露真凶/);
  assert.doesNotMatch(request.input, /后卷保密|不可带入|本卷收尾段/);
  const reply =
    "<think>隐藏思考</think>\n```json\n" +
    JSON.stringify({ chapters: batch(13) }) +
    "\n```";
  const accepted = parseChapterBatch(reply, request.count);
  const inserted = appendChapterBatch(book, request, accepted, 17);
  assert.equal(inserted.length, 10);
  assert.equal(book.chapters[book.index], later);
  assert.equal(book.chapters[10].volume, "启程");
  assert.equal(book.chapters[10].created, 17);
  assert.equal(inserted[0].step, null);
  assert.equal(inserted[0].prosePlan.outlineSource, "volume_ai");
  assert.equal(inserted[0].prosePlan.summary, "冲突1");
  assert.deepEqual(appendChapterBatch(book, request, accepted), []);
  const revived = roundtrip(lib).books[0];
  assert.equal(revived.chapters.length, 12);
  assert.equal(resolveVolumeWork(revived).pendingInVolume.length, 10);
  for (const c of revived.chapters.slice(1, -1)) c.body = "已写";
  const end = planningRequest(revived, resolveVolumeWork(revived));
  assert.equal(end.count, 2);
  assert.equal(end.start, 12);
  assert.match(end.input, /本卷收尾段/);
  assert.match(end.input, /冲突5/);
  assert.doesNotMatch(end.input, /冲突4|概要1|后卷保密/);
});

test("仅有规划的空卷能开始写作，纯空且无范围的旧卷仍被拒绝", () => {
  const draft = {
    ...plan,
    outline: JSON.stringify({ ...outline, chapters: [] }),
  };
  assert.deepEqual(parseOutline(draft.outline).titles, []);
  const { book, lib } = fixture();
  book.chapters = [];
  const next = resolveVolumeWork(book);
  assert.equal(next.start, 1);
  assert.equal(next.remaining, 16);
  const made = appendChapterBatch(book, planningRequest(book, next), batch(2));
  assert.equal(book.index, 0);
  assert.equal(made[0], book.chapters[0]);
  assert.equal(resolveVolumeWork(book).pendingInVolume.length, 2);
  assert.equal(roundtrip(lib).books[0].chapters[1].title, "计划2");
  assert.throws(() => parseOutline("归途\n第一卷"), /章题/);
});

test("响应不完整、目录变动、目标变更和坏数据都不半写一批章", () => {
  const { book } = fixture();
  book.chapters[0].body = "成稿";
  const ticket = planningRequest(book, resolveVolumeWork(book));
  const before = JSON.stringify(book);
  assert.throws(
    () =>
      appendChapterBatch(book, ticket, [
        batch()[0],
        { title: "\n", summary: "" },
      ]),
    /章名/,
  );
  assert.equal(JSON.stringify(book), before);
  assert.throws(() => parseChapterBatch('{"chapters":[]}', 2), /chapters/);
  assert.throws(() => parseChapterBatch('{"chapters":[', 2), /JSON/);
  assert.throws(() => parseChapterBatch('{"chapters":[{}]}', 2), /结果为空/);
  assert.throws(() => parseChapterBatch("{}", 11), /10/);
  assert.deepEqual(
    parseChapterBatch('{"chapters":[{},{"title":" 只有章名 "}]}', 1),
    [{ title: "只有章名", summary: "" }],
  );
  book.prosePlan.volumes[0].chapterCount = 2;
  assert.throws(() => appendChapterBatch(book, ticket, batch()), /目标/);
  assert.equal(book.chapters.length, 2);
  book.chapters.splice(1, 0, add(2));
  assert.throws(() => appendChapterBatch(book, ticket, batch()), /目录/);
  book.chapters.reverse();
  assert.throws(() => resolveVolumeWork(book), /目录/);
});
test("卷与章节新增字段落盘前校验，错误上下限不隐式退化为空卷", () => {
  for (const broken of [
    { chapterRange: { min: 5, max: 2 } },
    { chapterRange: { max: null } },
    { chapterCount: -1 },
    { chapterCount: 1.5 },
    { stages: [{ mustHappen: [3] }] },
  ]) {
    const { lib, book } = fixture();
    Object.assign(book.prosePlan.volumes[0], broken);
    assert.throws(() => roundtrip(lib), /工作流/);
    const malformed = {
      ...outline,
      volumes: [{ ...outline.volumes[0], ...broken }],
    };
    assert.throws(() => parseOutline(JSON.stringify(malformed)), /阶段|数量/);
  }
  const { lib, book } = fixture();
  book.chapters[0].prosePlan.outlineSource = "bad";
  assert.throws(() => roundtrip(lib), /章节计划/);
});
test("细纲按篇幅推算拍数，保留作者/Agent 已有信息，接受对象拍子和章末钩子", () => {
  const { book } = fixture(),
    c = book.chapters[0];
  assert.equal(chapterTargetWords(book), 2400);
  assert.deepEqual(chapterBudget(2400), {
    beatCount: 4,
    wordsPerBeat: 600,
    maxWords: 2880,
  });
  assert.equal(chapterBudget(800).beatCount, 3);
  assert.equal(chapterBudget(9000).beatCount, 8);
  assert.match(beatsRequest(book, c).input, /4 拍/);
  book.prosePlan.chapterTargetWords = "0.5 万字";
  assert.equal(chapterTargetWords(book), 5000);
  book.prosePlan.chapterTargetWords = "中等";
  assert.equal(chapterTargetWords(book), 3000);
  const detail = parseChapterBeats(
    JSON.stringify({
      beats: ["进港", { scene: "海边", purpose: "冲突", conflict: "退潮" }, {}],
      endHook: { text: "灯灭" },
    }),
  );
  assert.equal(detail, "1. 进港\n2. ［冲突］海边｜冲突：退潮\n章末钩子：灯灭");
  assert.equal(
    parseChapterBeats(JSON.stringify({ beats: Array(12).fill("新拍") })).split(
      "\n",
    ).length,
    10,
  );
  assert.throws(() => parseChapterBeats('{"beats":[{}]}'), /情节/);
  c.prosePlan.detail = detail;
  assert.equal(beatsRequest(book, c), null);
  c.prosePlan.detail = "";
  c.prosePlan.outlineSource = "user";
  assert.equal(beatsRequest(book, c), null);
  c.prosePlan.outlineSource = "volume_ai";
  c.prosePlan.planMeta = {
    source: "agent",
    beats: ["前去码头"],
    characters: [],
  };
  assert.equal(beatsRequest(book, c), null);
  assert.match(chapterPrompt(book, c), /前去码头/);
});

test("正文限制前情至 600 字、同卷下一章章纲、书内公开角色与设定，隔离已删除和引用材料", () => {
  const { book } = fixture();
  book.chapters[0].body = "不可带入旧文" + "潮".repeat(600);
  const current = book.chapters[1];
  current.prosePlan.summary = "老周出发";
  const future = add(3, "归来", "后文不得进入");
  future.prosePlan.summary = "下章海潮";
  book.chapters.push(future, add(4, "归来", "远期正文"));
  const actor = {
    kind: "角色",
    title: "周帆",
    content: "航海家",
    character: { aliases: ["老周"] },
    removed: false,
  };
  book.cards.push(
    actor,
    { ...actor, title: "周城", content: "商人" },
    { ...actor, title: "已删除", content: "删除正文", removed: true },
    { ...actor, title: "外部书", referenceId: 5, content: "引用正文" },
    { kind: "设定", title: "港口", content: "六座灯塔", removed: false },
    { kind: "灵感", title: "秘密", content: "私有灵感", removed: false },
  );
  const input = chapterPrompt(book, current);
  assert.equal(input.includes("潮".repeat(600)), true);
  for (const value of [
    "六座灯塔",
    "下章海潮",
    "老周",
    "有歧义",
    "航海家",
    "商人",
    "月圆涨潮",
    "时间倒流",
    "灯塔谜题",
    "2880",
  ])
    assert.ok(input.includes(value), value);
  assert.doesNotMatch(
    input,
    /不可带入旧文|后文不得进入|远期正文|删除正文|私有灵感|引用正文/,
  );
  assert.doesNotMatch(chapterPrompt(book, book.chapters[0]), /老周出发/);
  assert.throws(() => chapterPrompt(book, add(9)), /章节/);
  assert.equal(characters(book, "老周", [{ ...actor }]), "");
  assert.doesNotMatch(characters(book, "老周", [actor]), /周城/);
  assert.equal(characters(book, "风浪", [actor]), "");
  const checked = book.cards.filter(
    (c) => c.referenceId !== undefined || c.removed,
  );
  assert.match(characters(book, "老周", checked), /引用正文/);
  assert.doesNotMatch(characters(book, "老周", checked), /删除正文/);
});

test("作者备忘与前章状态按位置和已核验版本裁剪，未确认的候选、后续更正和过期记录不会混入", () => {
  const { book } = fixture();
  const [first, current] = book.chapters;
  first.body = "甲";
  first.memoryKey = "first";
  current.memoryKey = "next";
  const hash = (s) => String(s.length);
  const page = {
    stamp: ledgerIndex(book, hash)[0].stamp,
    text: {
      ...blankLedger(),
      summary: "已查证船名",
      opens: "海图来历",
      people: "老周｜东海",
    },
  };
  first.storyPage = page;
  first.proposedPage = {
    ...page,
    text: { ...page.text, summary: "待确认记录" },
  };
  book.memories = [
    { scope: "book", id: "a", content: "故事基调", updatedAt: 1 },
    {
      scope: "book",
      id: "b",
      content: "旧章更正",
      afterChapterKey: "first",
      updatedAt: 2,
    },
    {
      scope: "book",
      id: "c",
      content: "未来更正",
      afterChapterKey: "next",
      updatedAt: 3,
    },
  ];
  const input = chapterPrompt(book, current, { hash });
  for (const value of [
    "海图来历",
    "东海",
    "已查证船名",
    "旧章更正",
    "故事基调",
  ])
    assert.ok(input.includes(value), value);
  assert.doesNotMatch(input, /待确认记录|未来更正/);
  assert.equal(previousContext(book, 1).story, "");
  first.body = "此前章节已改";
  assert.doesNotMatch(
    chapterPrompt(book, current, { hash }),
    /已查证船名|海图来历/,
  );
});
test("正式场景提示词和自定义温度贯穿规划、细纲、续写和指定重写", () => {
  const { book } = fixture(),
    c = book.chapters[0];
  const promptEdits = {
    "workflow-writer.planTask": { text: "定制规划 {{起始章号}}/{{数量}}" },
    "workflow-writer.beatsTask": { text: "定制细纲" },
    "workflow-writer.contentSystem": {
      text: "定制正文 {{目标字数}}/{{上限字数}}",
      temperature: 0.46,
    },
    "workflow-writer.continueTask": { text: "从锚点开始写" },
  };
  assert.equal(chapterTemperature(), 0.82);
  assert.equal(chapterTemperature(promptEdits), 0.46);
  assert.match(beatsRequest(book, c, undefined, promptEdits).input, /定制细纲/);
  const partial = chapterPrompt(book, c, {
    partialText: "已写段落",
    promptEdits,
    baseText: "未选择的原文",
  });
  assert.match(partial, /定制正文 2400\/2880/);
  assert.match(partial, /已写段落/);
  assert.match(partial, /从锚点开始写/);
  assert.doesNotMatch(partial, /从头写完|未选择的原文/);
  const rewrite = chapterPrompt(book, c, {
    instruction: "改用对话",
    baseText: "原始底稿",
  });
  assert.match(rewrite, /改用对话/);
  assert.match(rewrite, /原始底稿/);
  c.body = "成稿";
  assert.match(
    planningRequest(book, resolveVolumeWork(book), promptEdits).input,
    /定制规划 2\/10/,
  );
});
