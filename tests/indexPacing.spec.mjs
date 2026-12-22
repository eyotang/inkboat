import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter, initial, decode } from "../src/core/library.ts";
import { newStudyProject } from "../src/core/studyCheckpoint.ts";
import { indexProfile, summarize, findings } from "../src/core/indexPacing.ts";
import { studyPlan } from "../src/core/report.ts";
import { studyHash } from "../src/exchange/studyArchive.ts";
import { paceArchive } from "../src/exchange/paceArchive.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
const profile = (b) => indexProfile(b, studyPlan(b, studyHash));
const table = (records, name = "canon") =>
  new TextEncoder().encode(
    JSON.stringify({ db: "ew-agent-" + name, store: "records", records }),
  );
test("普通作品的章节卡按草稿版本导入，手评不会覆盖峰值，旧卡不参与统计", () => {
  const d = initial();
  d.books[0].chapters[0].body = "潮声";
  const archive = unpack(exportArchive(d)),
    draft = archive.w.chapters[0];
  const { bookId, chapterId, localVersion, title, textContent } = draft;
  const v = {
    bookId: String(bookId),
    chapterId: String(chapterId),
    status: "active",
    sourceRevision: studyHash(
      JSON.stringify([localVersion, title, textContent]),
    ),
    card: {
      payoffs: [
        { type: "反转", strength: 3 },
        { type: "反转", strength: 5 },
      ],
      hooks: [
        { position: "start", type: "开场" },
        { position: "end", type: "疑问", strength: 4 },
        { position: "end", type: "悬念" },
      ],
      facts: ["保密", "细节"],
    },
  };
  function read() {
    archive.files["idb/agent-canon.json"] = table([
      { key: "card:" + bookId + ":" + chapterId, value: v },
    ]);
    return importArchive(pack(archive), "合成").data;
  }
  const data = read(),
    b = data.books[0],
    c = b.chapters[0];
  assert.equal(c.studyIndexKey, undefined);
  c.pace = 1;
  const p = profile(b);
  assert.equal(p.points[0].card.payoffPeak, 5);
  assert.deepEqual(p.summary.payoffTypes, [{ type: "反转", count: 2 }]);
  assert.deepEqual(p.summary.endHookTypes, [{ type: "疑问", count: 1 }]);
  assert.equal(p.summary.infoPerChapter, 2);
  assert.equal(JSON.stringify(c).includes("保密"), false);
  c.title += "改稿";
  assert.equal(profile(b).summary.indexedChapters, 0);
  c.agentPace.info = -1;
  assert.throws(() => decode(JSON.stringify(data)), /节奏/);
  v.sourceRevision = "过期";
  assert.equal(profile(read().books[0]).summary.indexedChapters, 0);
});
test("伏笔人工覆盖优先，按目录计算回收间隔，失去端点时忽略", () => {
  const b = book(1);
  b.studyProject = { ...newStudyProject(), id: -2 };
  b.chapters = [-5, -7, -19].map((id, i) => ({
    ...chapter(i + 1),
    studyChapterId: id,
  }));
  const thread = (id, status, to) => ({
    key: "thread:breakdown:-2:" + id,
    value: { threadId: id, status, plantedChapter: "-5", paidChapter: to },
  });
  const override = (id, status) => ({
    key: "thread-override:breakdown:-2:" + id,
    value: { status },
  });
  paceArchive({
    "idb/agent-canon.json": table([
      thread("a", "paid", "-7"),
      thread("b", "open", "-19"),
    ]),
    "idb/agent-author.json": table(
      [override("a", "open"), override("b", "paid")],
      "author",
    ),
  }).study([b]);
  assert.equal(profile(b).interval, "2.0");
  b.chapters.splice(1, 1);
  assert.equal(profile(b).interval, "1.0");
  b.chapters.pop();
  assert.equal(profile(b).interval, "—");
});
test("缺卡与跳号中断连续空窗，同长度取最早区间，逐项判断对标差距", () => {
  const point = (no) => ({
    no,
    card: {
      payoffCount: 0,
      payoffTypes: [],
      info: 4,
      endHook: { type: "悬念" },
    },
  });
  const a = summarize([
    point(1),
    point(2),
    { no: 3 },
    point(4),
    point(6),
    point(7),
    { no: 8 },
    { no: 9 },
  ]);
  assert.deepEqual(a.longestPayoffGap, { length: 2, from: 1, to: 2 });
  assert.equal(a.indexedChapters, 5);
  assert.equal(a.totalChapters, 8);
  const b = {
    ...a,
    payoffsPerChapter: 1,
    infoPerChapter: 1,
    longestPayoffGap: { length: 0 },
  };
  assert.equal(findings({ ...a, endHookRate: 0.5 }, b).length, 5);
  assert.equal(
    findings(
      { ...a, endHookRate: 0.85, endHookTypes: [] },
      { ...a, payoffsPerChapter: 0.3 },
    )[0].includes("接近"),
    true,
  );
  assert.equal(findings(summarize([]), summarize([])).length, 2);
});
