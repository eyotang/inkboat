import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { newPlan, fillSettings, revisionInput } from "../src/core/plans.ts";
import {
  readOutline,
  parseOutline,
  changeRange,
} from "../src/core/planOutline.ts";
import {
  applyWorkflowSettings,
  workflowCards,
} from "../src/core/workflowSettings.ts";
import {
  workflowProsePlan,
  resolveVolumeWork,
  beatsRequest,
} from "../src/core/workflowPlanning.ts";
import { legacy, readTransfer, singleBook } from "../src/exchange/legacy.ts";
import {
  exportArchive,
  importArchive,
  unpack,
} from "../src/exchange/archive.ts";
const outline = {
  title: "港口",
  volumes: [
    {
      id: 1,
      title: "出海",
      chapterCount: 3,
      stages: [
        {
          id: "一",
          title: "遇险",
          goal: "救人",
          startState: "困在海上",
          endState: "获救",
          mustHappen: ["暴雨"],
        },
      ],
    },
    {
      id: 2,
      title: "归来",
      chapterCount: 10,
      chapterCountMode: "dynamic",
      chapterRange: { min: 8, max: 12 },
    },
  ],
  worldItems: ["潮汐"],
  chapters: [],
};
const draft = () => ({
  ...newPlan("fixture"),
  idea: "航海",
  outline: JSON.stringify(outline),
  step: 3,
});
const settings = {
  worldCards: [
    { title: "港口", content: "海边小镇", bullets: ["有码头"], tags: ["潮湿"] },
  ],
  core: {
    cultivation: {
      intro: "海上等级",
      realms: [{ name: "见习", desc: "水手" }],
    },
    ability: {
      innate: { title: "方向感", desc: "识路" },
      dimensions: ["夜视"],
    },
    mechanics: { items: [{ title: "潮汐", desc: "一日两次" }] },
    resources: { intro: "食物有限" },
  },
  characters: [
    {
      name: "大海",
      aliases: ["老海", "船长", "Captain Hai"],
      gender: "男",
      keywords: "果敢、机智",
      identity: "船东",
      motivation: "救人",
      background: "出身渔村",
    },
    { name: "阿兰", gender: "女" },
  ],
  storylines: [
    { title: "出海", desc: "避风暴", keyEvent: "遇险" },
    { title: "重逢", desc: "团聚", keyEvent: "找到家人" },
  ],
};
test("旧版结构化设定按原版写入角色、世界和故事线，编辑后仅使用最终值", () => {
  const row = draft();
  assert.match(revisionInput(row), /"worldCards"/);
  fillSettings(row, JSON.stringify({ setting: settings }));
  assert.match(row.coreSetting, /见习：水手/);
  assert.match(row.characters, /船长/);
  row.characters = row.characters
    .replace("老海", "海叔")
    .replace("阿兰", "小兰");
  row.storylines = row.storylines.replace("团聚", "寻找家人");
  const lib = initial(),
    book = lib.books[0];
  applyWorkflowSettings(book, row);
  const copy = decode(JSON.stringify(lib)).books[0];
  const cards = copy.cards;
  assert.equal(cards.length, 8);
  assert.equal(cards[0].content, "1. 潮汐");
  assert.match(cards[1].content, /有码头\n标签：潮湿/);
  assert.deepEqual(
    cards.slice(2, 6).map((c) => c.world.type),
    [4, 2, 5, 3],
  );
  assert.deepEqual(cards[6].character.aliases, ["海叔", "船长", "Captain Hai"]);
  assert.deepEqual(cards[6].character.tags, ["果敢", "机智"]);
  assert.equal(cards[7].title, "小兰");
  assert.equal(cards[7].character.gender, 0);
  assert.equal(cards[6].character.background, "出身渔村");
  assert.equal(copy.stories.storylines[1].summary, "寻找家人");
  assert.equal(copy.stories.storylines[1].lineType, "branch");
  assert.equal(copy.stories.storylines[0].goal, "遇险");
  assert.doesNotMatch(JSON.stringify(copy), /老海|团聚|阿兰/);
  assert.equal(
    workflowCards({ ...draft(), settings: JSON.stringify(settings) }).length,
    8,
  );
  const old = { ...draft(), outline: "海\n一" };
  fillSettings(
    old,
    "【世界背景】\n旧文\n【核心设定】\n小船\n【角色卡】\n角色姓名：船长\n身份与动机：回家\n【故事线】\n抵岸",
  );
  assert.equal(workflowCards(old)[0].character.personality, "回家");
});
test("原版包装大纲、平铺数字卷号、占位模板和修改后的范围均可往返", () => {
  const source = {
    ...outline,
    infoItems: [{ label: "作品简介", value: "海上冒险" }],
    summary: "远行",
    chapters: [
      {
        title: "重逢",
        volumeId: 2,
        summary: "本卷第 2 个推进点：会面",
        chapterNo: 3,
        stageId: "二",
      },
    ],
  };
  const raw =
    "<think>分析</think>\n```json\n" +
    JSON.stringify({ outline: source }) +
    "\n```";
  const doc = readOutline(raw);
  assert.equal(doc.storyHook, "远行");
  assert.equal(doc.intro, "海上冒险");
  assert.equal(doc.volumes[0].chapters.length, 0);
  assert.equal(doc.volumes[1].chapters[0].expanded, true);
  doc.volumes[1].chapters[0].expanded = false;
  changeRange(doc.volumes[1], "max", 16);
  const second = parseOutline(JSON.stringify(doc)).volumes[1];
  assert.equal(second.chapterCount, 12);
  assert.equal(second.chapters[0].expanded, false);
  assert.equal(second.chapters[0].chapterNo, 3);
  assert.equal(second.chapters[0].stageId, "二");
});
const packet = () => ({
  version: 1,
  book: {
    id: 7,
    title: "港口",
    perspective: "first",
    globalInstruction: { workflowRunId: -113 },
  },
  volumes: outline.volumes.map(({ id, title, ...planMeta }, i) => ({
    id,
    title,
    sortNo: i + 1,
    bookId: "7",
    summary: "卷概述" + i,
    planMeta,
  })),
  chapters: [null, "incomplete", "review_required"].map(
    (workflowStatus, i) => ({
      id: 30 + i,
      bookId: "7",
      volumeId: "1",
      sortNo: i + 1,
      title: "第" + (i + 1) + "章",
      summary: "章纲" + i,
      workflowStatus,
      textContent: i === 2 ? "待作者核对" : "",
      contentJson:
        i === 1
          ? { type: "doc", content: [{ type: "paragraph", content: [] }] }
          : null,
      planMeta: {
        outlineSource: "volume_ai",
        expandedOutline: {
          beats: [{ scene: "救人", purpose: "高潮" }],
          endHook: { text: "再聚" },
        },
      },
    }),
  ),
});
function verify(book) {
  const work = resolveVolumeWork(book);
  assert.equal(work.pendingInVolume.length, 1);
  assert.equal(work.pendingInVolume[0].title, "第2章");
  assert.equal(work.remaining, 11);
  assert.equal(book.prosePlan.volumes[0].stages[0].goal, "救人");
  assert.equal(book.prosePlan.volumes[1].chapterCount, 10);
  assert.equal(book.prosePlan.perspective, "第一人称");
  assert.equal(book.chapters[1].rich, null);
  assert.equal(book.chapters[1].formatted, null);
  assert.equal(beatsRequest(book, book.chapters[1]), null);
  assert.equal(
    book.chapters[1].prosePlan.detail,
    "1. ［高潮］救人\n章末钩子：再聚",
  );
  assert.equal(book.chapters[2].body, "待作者核对");
}
test("原版数据库与单书包只续写明确未完成章节，保留空卷、细纲与未核对原稿", async () => {
  const source = packet();
  verify(readTransfer(JSON.stringify(source)).books[0]);
  const row = (v) => ({ ...v, payload: JSON.stringify(v) });
  const tables = {
    local_books: [row(source.book)],
    local_volumes: source.volumes.map(row),
    local_chapters: source.chapters.map(row),
    chapter_contents: source.chapters.map((c) =>
      row({ ...c, chapterId: c.id, userId: "guest" }),
    ),
  };
  const restored = await legacy(
    async (sql) =>
      sql.includes("quick_check")
        ? [{ quick_check: "ok" }]
        : (tables[sql.match(/FROM (\w+)/)?.[1]] ?? []),
    "fixture",
  );
  verify(restored.books[0]);
  source.chapters[1].contentJson.content[0].attrs = { align: "center" };
  const rich = readTransfer(JSON.stringify(source)).books[0].chapters[1];
  assert.ok(rich.rich);
  assert.ok(rich.formatted);
});
test("普通旧书附带章纲或未知卷元数据也不开启工作流", () => {
  const source = packet();
  delete source.book.globalInstruction;
  for (const c of source.chapters) {
    delete c.workflowStatus;
    c.planMeta = { source: "other" };
  }
  const old = readTransfer(JSON.stringify(source)).books[0];
  assert.equal(old.prosePlan, undefined);
  assert.equal(old.chapters[0].workflowIncomplete, undefined);
  const output = singleBook(old);
  assert.equal(output.book.globalInstruction, undefined);
  assert.equal(output.chapters[1].workflowStatus, undefined);
  assert.deepEqual(output.volumes[1].planMeta, source.volumes[1].planMeta);
});
test("单书与整库都保留全空动态卷，完整正文再次交换后不重复排队", () => {
  const data = initial(),
    book = data.books[0];
  book.prosePlan = workflowProsePlan(draft());
  book.volumeNames = book.prosePlan.volumes.map((v) => v.title);
  book.chapters = [];
  const serialized = singleBook(book);
  assert.equal(serialized.book.globalInstruction.workflowRunId, undefined);
  for (const restored of [
    readTransfer(JSON.stringify(serialized)),
    importArchive(exportArchive(data), "fixture").data,
  ]) {
    const b = restored.books[0];
    assert.equal(b.chapters.length, 0);
    assert.equal(resolveVolumeWork(b).remaining, 13);
    assert.equal(b.prosePlan.chapterTargetWords, "3000字");
    assert.equal(b.prosePlan.volumes[1].chapterRange.min, 8);
  }
  const base = exportArchive(readTransfer(JSON.stringify(packet())));
  const edited = importArchive(base, "source").data;
  const target = edited.books[0].chapters[1];
  target.body = "完成";
  delete target.workflowIncomplete;
  const refreshed = exportArchive(edited, base);
  const doc = unpack(refreshed);
  assert.equal(doc.lib.chapters[1].workflowStatus, null);
  assert.equal(doc.lib.chapters[2].workflowStatus, "review_required");
  const revived = importArchive(refreshed, "copy").data.books[0];
  assert.equal(resolveVolumeWork(revived).volume.title, "归来");
});
test("修改已导入的原版拍子、钩子与来源后重复导出保留最终文本，不改其他元数据", () => {
  const source = packet();
  source.chapters[1].planMeta.opaque = { future: 9 };
  const b = readTransfer(JSON.stringify(source)).books[0];
  assert.deepEqual(
    singleBook(b).chapters[1].planMeta,
    source.chapters[1].planMeta,
  );
  const p = b.chapters[1].prosePlan;
  p.detail = "1. 起航\n2. 见面\n3. 归来\n章末钩子：月圆";
  p.outlineSource = "user";
  const transfer = singleBook(b);
  assert.deepEqual(transfer.chapters[1].planMeta.opaque, { future: 9 });
  assert.deepEqual(transfer.chapters[1].planMeta.expandedOutline, {
    beats: ["起航", "见面", "归来"],
    endHook: "月圆",
  });
  const copy = readTransfer(JSON.stringify(transfer)).books[0];
  assert.equal(copy.chapters[1].prosePlan.detail, p.detail);
  assert.equal(copy.chapters[1].prosePlan.outlineSource, "user");
});
test("删除前卷再追加分卷后自动分配的标识不与保留卷冲突", () => {
  const doc = readOutline(
    '{"title":"海上","volumes":[{"title":"甲","chapterCount":2},{"title":"乙","chapterCount":4}]}',
  );
  doc.volumes.shift();
  doc.volumes.push({ title: "丙", summary: "", chapterCount: 6, chapters: [] });
  const saved = parseOutline(JSON.stringify(doc));
  assert.notEqual(saved.volumes[0].id, saved.volumes[1].id);
});
