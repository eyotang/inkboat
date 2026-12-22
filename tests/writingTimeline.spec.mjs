import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, chapter, decode } from "../src/core/library.ts";
import {
  timelineRows,
  timelineChapter,
  timelineChapterLabel,
  timelineAnchor,
  moveEvent,
  saveEvent,
  eventForm,
  timelinePrompt,
  timelineAnswer,
  bindEvent,
  timelineBindings,
} from "../src/core/timeline.ts";
import {
  sectionAt,
  recycleSection,
  restoreSection,
} from "../src/core/sections.ts";
import { emptyStories, storyKey } from "../src/core/stories.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";
import { exportBookJson, parseBookJson } from "../src/exchange/bookTransfer.ts";
import {
  prepareDatabase,
  databaseStatements,
  readDatabase,
} from "../src/exchange/database.ts";

function fixture() {
  const data = initial(),
    b = data.books[0];
  b.chapters.push({
    ...chapter(2),
    title: b.chapters[0].title,
    body: "风起潮落",
  });
  b.cards = ["角色", "设定", "角色", "设定"].map((kind) => ({
    kind,
    title: "同名",
    content: "",
    removed: false,
  }));
  b.stories = emptyStories();
  b.stories.storylines.push({ id: 12, title: "归航", lineType: "main" });
  b.stories.storylineNodes.push({ id: 16, title: "钟声", storylineId: "12" });
  const d = eventForm(b);
  Object.assign(d, {
    title: "出港",
    timeLabel: "立秋",
    chapter: b.chapters[1],
    line: "12",
    characters: [b.cards[2]],
    settings: [b.cards[3]],
    parallel: [{ title: "远山", lineType: "branch" }],
  });
  const first = saveEvent(b, d);
  const second = saveEvent(b, {
    ...eventForm(b),
    title: "返程",
    timeLabel: "霜降",
    related: [first],
  });
  moveEvent(b, second, first);
  assert.equal(
    bindEvent(b, first, b.stories.storylineNodes[0], {
      chapter: b.chapters[1],
      body: "风起潮落",
      start: 2,
      end: 4,
    }),
    true,
  );
  return data;
}
function verify(b) {
  const rows = timelineRows(b);
  assert.deepEqual(
    rows.map((c) => c.title),
    ["返程", "出港", "远山"],
  );
  const d = eventForm(b, rows[1]);
  assert.equal(d.chapter, b.chapters[1]);
  assert.equal(d.line, String(b.stories.storylines[0].id));
  assert.deepEqual(d.characters, [b.cards.filter((c) => c.kind === "角色")[1]]);
  assert.deepEqual(d.settings, [b.cards.filter((c) => c.kind === "设定")[1]]);
  assert.deepEqual(eventForm(b, rows[0]).related, [rows[1]]);
  const link = timelineBindings(b, rows[1])[0];
  assert.equal(link.anchorText, "潮落");
  assert.equal(String(link.chapterId), storyKey(b.chapters[1]));
}
test("时间线的并列事件、章节、角色、设定、故事线和选区绑定在重排后跨 ZIP、SQLite 与单书重开", async () => {
  const data = decode(JSON.stringify(fixture()));
  verify(data.books[0]);
  const bytes = exportArchive(data),
    round = importArchive(bytes, "archive").data;
  verify(round.books[0]);
  verify(parseBookJson(exportBookJson(round.books[0])).book);
  const db = new DatabaseSync(":memory:");
  try {
    const tables = prepareDatabase(exportArchive(round, bytes));
    db.exec([...databaseStatements(tables.tables)].join(""));
    const sqlite = await readDatabase(
      async (q) => db.prepare(q).all(),
      tables.assets,
    );
    verify(importArchive(sqlite.bytes, "sqlite").data.books[0]);
  } finally {
    db.close();
  }
});
test("时间线拒绝已失效的关联和空标题，不在失败路径改写现有资料", () => {
  const b = fixture().books[0],
    snapshot = JSON.stringify(b);
  assert.throws(
    () => saveEvent(b, { ...eventForm(b), timeLabel: "夏" }),
    /名称/,
  );
  assert.throws(
    () =>
      saveEvent(b, {
        ...eventForm(b),
        title: "回声",
        timeLabel: "夏",
        chapter: chapter(2),
      }),
    /关联/,
  );
  assert.equal(
    bindEvent(b, timelineRows(b)[0], undefined, {
      chapter: b.chapters[1],
      body: "旧稿",
      start: 0,
      end: 1,
    }),
    false,
  );
  assert.equal(JSON.stringify(b), snapshot);
});
test("时间线提取只带本章，矛盾检测只带节点，解析有界且拒绝异常建议", () => {
  const b = fixture().books[0],
    rows = timelineRows(b);
  const extract = timelinePrompt({}, "AI提取", b.chapters[1], rows);
  assert.ok(extract.includes("风起潮落") && !extract.includes("返程"));
  const check = timelinePrompt({}, "检测", b.chapters[1], rows);
  assert.ok(check.includes("返程") && !check.includes("风起潮落"));
  assert.equal(
    timelineAnswer(
      "检测",
      JSON.stringify({
        issues: [{ title: "错位", message: "已到达", suggestion: "交换" }],
      }),
    ).issues.length,
    1,
  );
  for (const text of [
    '{"events":[{}]}',
    '{"events":false}',
    JSON.stringify({ events: Array(100).fill(null) }),
  ])
    assert.throws(() => timelineAnswer("补全", text));
});

test("只修改摘要时保留已回收章节的原始挂点，恢复后仍指向同名正确章节", () => {
  const data = fixture(),
    book = data.books[0],
    item = sectionAt(book, "chapter", 1);
  assert.equal(recycleSection(book, item), "");
  const card = timelineRows(book)[1],
    key = card.material.chapterId;
  assert.equal(timelineChapter(book, ""), undefined);
  assert.equal(timelineChapter(book, key), undefined);
  assert.match(timelineChapterLabel(book, key), /^已回收/);
  const form = eventForm(book, card);
  assert.equal(form.chapter, undefined);
  assert.equal(form.retainedChapterId, key);
  saveEvent(book, { ...form, summary: "离岸" });
  const restored = decode(JSON.stringify(data)).books[0];
  assert.equal(restoreSection(restored, restored.sectionTrash[0]), true);
  const event = timelineRows(restored)[1];
  assert.equal(event.content, "离岸");
  assert.equal(event.material.chapterId, key);
  assert.equal(eventForm(restored, event).chapter, restored.chapters[1]);
  assert.equal(eventForm(restored, event).chapter.body, "风起潮落");
});
test("明确解除后恢复不会误绑，原有关联不允许用表单外的标识替换", () => {
  const book = fixture().books[0],
    item = sectionAt(book, "chapter", 1);
  recycleSection(book, item);
  const card = timelineRows(book)[1],
    form = eventForm(book, card);
  assert.throws(
    () => saveEvent(book, { ...form, retainedChapterId: "elsewhere" }),
    /关联/,
  );
  saveEvent(book, { ...form, retainedChapterId: undefined });
  restoreSection(book, item);
  assert.equal(card.material.chapterId, null);
  assert.equal(eventForm(book, card).chapter, undefined);
});
test("锚点按 UTF-16 起止位置核对，拒绝挪位同句，旧数据仅在唯一匹配时回退", () => {
  const body = "🌧潮落。潮落。",
    link = { anchorText: "潮落", anchorStart: 5, anchorEnd: 7 };
  assert.equal(timelineAnchor(body, link), 5);
  assert.equal(timelineAnchor("🌧潮落。涨潮。", link), undefined);
  assert.equal(timelineAnchor(body, { ...link, anchorStart: 0 }), undefined);
  assert.equal(timelineAnchor(body, { anchorText: "潮落" }), undefined);
  assert.equal(timelineAnchor("🌧潮落。", { anchorText: "潮落" }), 2);
  assert.equal(
    timelineAnchor("潮落", { ...link, anchorStart: 0, anchorEnd: 2 }),
    0,
  );
});
test("仅改事件摘要不得截断已有多条故事线，旧段落被替换后可重新绑定同一位置", () => {
  const book = fixture().books[0],
    event = timelineRows(book)[1],
    b = book.stories;
  b.storylines.push({ id: 21, title: "彼岸", lineType: "branch" });
  b.timelineLinks.push({ eventId: storyKey(event), storylineId: "21" });
  const prior = JSON.stringify(b.timelineLinks);
  saveEvent(book, { ...eventForm(book, event), summary: "船头" });
  assert.equal(JSON.stringify(b.timelineLinks), prior);
  const c = book.chapters[0];
  c.body = "灯火";
  const bind = () =>
    bindEvent(book, event, undefined, {
      chapter: c,
      body: c.body,
      start: 0,
      end: 2,
    });
  assert.equal(bind(), true);
  assert.equal(bind(), false);
  c.body = "钟声";
  assert.equal(bind(), true);
});
