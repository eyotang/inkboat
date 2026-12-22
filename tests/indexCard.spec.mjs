import { indexProfile } from "../src/core/indexPacing.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  indexJob,
  verifyJob,
  readStudyAnswer,
  addStudyAnswer,
} from "../src/core/breakdown.ts";
import {
  studyHash,
  projectZip,
  readProjects,
} from "../src/exchange/breakdown.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";
import { indexText } from "../src/core/indexCard.ts";
import { receiveStudyProgress } from "../src/core/studyMerge.ts";
import { studyPlan } from "../src/core/report.ts";
import { historyProgress } from "../src/core/studyHistory.ts";
const card = {
  narrativeOrder: 1,
  oneLine: "出海",
  facts: [{ factId: "f-1-1", text: "离港", quote: "浪花" }],
  events: [],
  stateChanges: [],
  knowledge: [],
  threads: [],
  hooks: [{ position: "end", type: "期待", text: "明天", strength: 4 }],
  payoffs: [{ type: "收获", strength: 5, amplified: false, quote: "浪花" }],
  emotion: { open: "愁", peak: "静", close: "喜" },
};
function fixture() {
  const d = initial();
  delete d.starterId;
  const b = d.books[0];
  b.name = "海港";
  const c = b.chapters[0];
  c.body = "风吹浪花";
  c.title = "白帆";
  return { d, b, c };
}
function fill(b) {
  const j = indexJob(b, 1, studyHash);
  verifyJob(b, j, studyHash);
  addStudyAnswer(b, j, {}, readStudyAnswer(b, j, JSON.stringify(card)));
}
test("章节索引严格校验对象、枚举、引文、章号与上限，改稿使预览失效", () => {
  const { b, c } = fixture(),
    job = indexJob(b, 1, studyHash);
  for (const change of [
    { narrativeOrder: 2 },
    { events: undefined },
    { oneLine: "字".repeat(121) },
    { facts: [{ ...card.facts[0], quote: "不存在" }] },
    { hooks: [{ ...card.hooks[0], type: "非枚举" }] },
    { payoffs: [{ ...card.payoffs[0], strength: 6 }] },
    { extra: "未知字段" },
  ])
    assert.throws(
      () => readStudyAnswer(b, job, JSON.stringify({ ...card, ...change })),
      /章节索引/,
    );
  c.body += "新稿";
  assert.throws(() => verifyJob(b, job, studyHash), /重新预览/);
  const text = "𠀀".repeat(40000);
  assert.deepEqual(indexText(text + "尾"), { text, truncated: true });
});
test("普通书稿、独立项目、整库与跨窗进度保留索引，改稿后旧卡不外发", () => {
  const { d, b, c } = fixture();
  const before = decode(JSON.stringify(d));
  fill(b);
  const check = (chapter) =>
    assert.deepEqual(JSON.parse(chapter.agentPace.document), card);
  check(c);
  assert.equal(b.runs.length, 0);
  assert.throws(() => indexJob(b, 1, studyHash), /已更新/);
  const original = before.books[0].chapters[0];
  assert.ok(receiveStudyProgress(before, decode(JSON.stringify(d))));
  check(original);
  check(importArchive(exportArchive(d), "回读").data.books[0].chapters[0]);
  const ref = readProjects(projectZip(b))[0];
  check(ref.chapters[0]);
  assert.equal(
    historyProgress(ref, studyPlan(ref, studyHash), [], false).indexed,
    1,
  );
  c.body += "新稿";
  assert.equal(readProjects(projectZip(b))[0].chapters[0].agentPace, undefined);
});
test("前章人物按称谓过滤，沿用线索编号并根据实际目录计算回收间隔", () => {
  const { b, c } = fixture();
  const j = indexJob(b, 1, studyHash);
  const plant = {
    kind: "promise",
    action: "plant",
    text: "承诺",
    quote: "浪花",
  };
  const doc = {
    ...card,
    threads: [plant],
    events: [
      {
        eventId: "a",
        summary: "起航",
        characters: ["船长", "沈星", "师父"].map((name) => ({
          kind: "character",
          name,
        })),
        storyOrder: 10,
        isFlashback: false,
        isMisdirection: false,
      },
    ],
  };
  addStudyAnswer(b, j, {}, readStudyAnswer(b, j, JSON.stringify(doc)));
  b.chapters.push({ ...c, title: "返航", agentPace: undefined });
  const next = indexJob(b, 2, studyHash);
  const input = JSON.parse(next.text);
  assert.equal(input.previousChapter, card.oneLine);
  assert.ok(
    input.characters.some(
      (c) => c.id === "沈星" && c.name === "沈星" && !c.aliases.length,
    ),
  );
  assert.ok(!input.characters.some((c) => c.name === "师父"));
  assert.equal(input.openThreads.length, 1);
  const finish = (threadId) =>
    JSON.stringify({
      ...card,
      narrativeOrder: 2,
      threads: [{ ...plant, action: "payoff", threadId }],
    });
  assert.throws(() => readStudyAnswer(b, next, finish("unknown")), /未知线索/);
  addStudyAnswer(
    b,
    next,
    {},
    readStudyAnswer(b, next, finish(input.openThreads[0].threadId)),
  );
  assert.equal(indexProfile(b, studyPlan(b, studyHash)).interval, "1.0");
  c.body += "新稿";
  assert.equal(indexProfile(b, studyPlan(b, studyHash)).interval, "—");
});
