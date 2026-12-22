import { historyProgress } from "../src/core/studyHistory.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, decode } from "../src/core/library.ts";
import { studyPlan } from "../src/core/report.ts";
import { workbenchReportJob } from "../src/core/breakdown.ts";
import { matching, upcoming, studyRows } from "../src/core/studyWork.ts";
import {
  studyHash,
  projectZip,
  readProjects,
} from "../src/exchange/breakdown.ts";
import { studyFile, encodeStudies } from "../src/exchange/studyArchive.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
const text = (x) => new TextDecoder().decode(x);
const table = (bytes) =>
  JSON.parse(text(unpack(bytes).files[studyFile])).records;
const plan = (b) => studyPlan(b, studyHash);
function fixture(id = -1, first = -11, title = "云海", all = false) {
  const chapters = [0, 1].map((n) => ({
    id: first - n,
    title: "灯" + n,
    status: all || !n ? "done" : "processing",
    sortNo: n + 1,
    wordCount: 5,
  }));
  const project = {
    id,
    title,
    author: "林岸",
    tags: ["悬疑"],
    mood: "安静",
    characterNames: ["雾"],
    chapters,
    custom: "保存未知信息",
    createTime: "2025-10-23T12:00:00Z",
    updateTime: "2025-10-27T12:00:00Z",
    report: all ? { editorNotes: "船声" } : null,
  };
  return [
    { key: "project:" + id, value: project },
    ...chapters.map((c, i) => ({
      key: "content:" + c.id,
      value: {
        chapterId: c.id,
        projectId: id,
        paragraphs: ["潮水" + i, title],
        paragraphInsightIds: c.status === "done" ? [null, 6] : [null, null],
        analysis:
          c.status === "done"
            ? {
                summary: "来信",
                outline: [
                  { id: 6, title: "灯塔", range: "2-2段", text: "伏笔" },
                ],
                findings: [{ kind: "伏笔" }],
              }
            : null,
        coverage: { complete: true },
      },
    })),
  ];
}
function bundle(rows) {
  const p = unpack(exportArchive(initial()));
  p.files[studyFile] = encodeStudies(rows);
  return pack(p);
}
test("整库中作品与拆书项目分开保存，卡片、手记、手评、历史和原字段经 SQLite 回读", async () => {
  const bytes = bundle(fixture());
  const a = importArchive(bytes, "首批");
  assert.equal(a.items.books, 1);
  assert.equal(a.studyCount, 1);
  const p = a.data.books[1];
  assert.equal(p.studySource, true);
  assert.equal(p.studyProject.author, "林岸");
  assert.equal(plan(p).items[0].analysis.outline[0].startPara, 2);
  assert.equal(studyRows(p.chapters, plan(p))[1].state, "失败");
  p.studyNotes = { 编辑手记: "灯是线索" };
  p.chapters[0].pace = 3;
  p.index = 1;
  p.chapters[0].studyNotes = { 剧情细纲: "船入港" };
  p.chapters[0].history = ["原稿"];
  p.chapters[0].versionMeta = [{ title: "夜稿" }];
  p.jot = "首尾呼应";
  p.chapters[1].body = "换稿";
  const saved = exportArchive(
    decode(JSON.stringify(a.data)),
    bytes,
    false,
    true,
  );
  assert.equal(unpack(saved).lib.books.length, 1);
  const [meta, first, second] = table(saved).map((r) => r.value);
  assert.equal(meta.custom, "保存未知信息");
  assert.equal(meta.id, -1);
  assert.equal(meta.chapters[1].status, "wait");
  assert.equal(meta.progress, 50);
  assert.equal(first.analysis.findings[0].kind, "伏笔");
  assert.equal(second.coverage, undefined);
  const { tables, assets } = prepareDatabase(saved),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    const b = importArchive(copy.bytes, "回读").data.books[1];
    assert.equal(b.index, 1);
    assert.deepEqual(b.studyNotes, p.studyNotes);
    assert.equal(b.jot, p.jot);
    assert.equal(b.chapters[0].pace, 3);
    assert.deepEqual(b.chapters[0].studyNotes, p.chapters[0].studyNotes);
    assert.equal(b.chapters[0].versionMeta[0].title, "夜稿");
    assert.equal(b.chapters[1].body, "换稿");
    assert.equal(b.chapters[1].studyWork, undefined);
  } finally {
    db.close();
  }
  const separate = projectZip(p);
  assert(!text(unpack(separate).files[studyFile]).includes("灯是线索"));
  assert.equal(importArchive(separate, "单独").studyCount, 1);
  assert.equal(readProjects(separate)[0].studyProject.id, -1);
});
test("同号保留在前项目，跨项目同号章节连同正文重新编号，报告只属于原项目", () => {
  const first = bundle(fixture());
  const second = bundle([
    ...fixture(-1, -22, "冲突"),
    ...fixture(-2, -11, "新项目", true),
  ]);
  const merged = combineArchives([first, second]);
  const a = importArchive(merged, "成员");
  assert.equal(a.items.books, 2);
  assert.equal(a.studyCount, 2);
  const [left, right] = a.data.books.slice(-2);
  assert.equal(left.name, "云海");
  assert.equal(right.name, "新项目");
  assert.equal(plan(right).review.editorNotes, "船声");
  assert.notEqual(
    left.chapters[0].studyChapterId,
    right.chapters[0].studyChapterId,
  );
  assert.equal(left.chapters[0].body, "潮水0\n云海");
  assert.equal(right.chapters[0].body, "潮水0\n新项目");
  assert.equal(table(merged).length, 6);
});
test("会话专用和删空的项目不进入公开历史，回收后不会从底包复活，旧书库原样保留", () => {
  const hidden = fixture(-9, -99, "会话");
  hidden[0].value.visibility = "conversation";
  const bytes = bundle([
    ...fixture(),
    ...hidden,
    { key: "project:42", value: { id: 42, title: "已删空", chapters: [] } },
  ]);
  const a = importArchive(bytes, "来源");
  assert.equal(a.studyCount, 1);
  assert.equal(a.studyWarnings.length, 3);
  a.data.books.pop();
  const saved = exportArchive(a.data, bytes);
  assert.equal(importArchive(saved, "重开").studyCount, 0);
  assert.equal(table(saved).length, 4);
  delete a.data.books[0].archive.studyProjected;
  assert.deepEqual(table(exportArchive(a.data, bytes)), table(bytes));
});
test("章节归属或重复章号错误阻止整库恢复，不能借其他批次的章节补齐", () => {
  const a = fixture();
  a[2].value.projectId = -2;
  assert.throws(() => importArchive(bundle(a), "坏"), /其他项目/);
  const b = fixture();
  b[0].value.chapters[1].sortNo = 1;
  assert.throws(() => importArchive(bundle(b), "坏"), /排序/);
  const c = fixture();
  c.pop();
  assert.throws(
    () => combineArchives([bundle(fixture(-2)), bundle(c)]),
    /缺失/,
  );
});
test("重开后书名相同、章题相同也不混淆，改稿使旧卡和报告同时失效", () => {
  const bytes = bundle([
    ...fixture(-1, -11, "同名", true),
    ...fixture(-2, -21, "同名", true),
  ]);
  const a = importArchive(bytes, "原");
  a.data.books[2].chapters[0].body = "改写";
  const restored = importArchive(exportArchive(a.data, bytes), "重开");
  assert.equal(plan(restored.data.books[1]).review.editorNotes, "船声");
  assert.equal(plan(restored.data.books[2]).review, undefined);
  assert.equal(plan(restored.data.books[2]).done, 1);
});
test("普通稿的拆书手记、历史卡和评分随合批换号，不登记成可供 Agent 读取的项目", () => {
  function bytes(label) {
    const d = initial(),
      b = d.books[0],
      c = b.chapters[0];
    b.name = "同名";
    c.title = "同章";
    c.body = "正文";
    c.studyNotes = { 剧情细纲: label };
    c.pace = 4;
    c.studyId = 7;
    b.studyNotes = { 编辑手记: "评" + label };
    b.runs = [
      {
        task: "拆解",
        time: 99,
        studyId: 7,
        study: plan(b).items[0].key,
        model: "测试",
        output: JSON.stringify({ summary: label }),
        inputTokens: 8,
        outputTokens: 3,
        applied: false,
      },
    ];
    return exportArchive(d);
  }
  const archive = combineArchives([bytes("甲"), bytes("乙")]);
  const data = importArchive(archive, "追加").data;
  assert.equal(data.books.length, 2);
  for (const [i, label] of ["甲", "乙"].entries()) {
    const b = data.books[i];
    assert(!b.studySource);
    assert.equal(plan(b).items[0].analysis.summary, label);
    assert.equal(b.studyNotes.编辑手记, "评" + label);
    assert.equal(b.chapters[0].studyNotes.剧情细纲, label);
    assert.equal(b.chapters[0].pace, 4);
  }
  data.books[0].chapters[0].body = "换稿";
  assert.equal(
    plan(importArchive(exportArchive(data, archive), "复测").data.books[0])
      .done,
    0,
  );
});

test("拆书删章后全库不复活旧正文，删除最后一章仍可备份普通作品", () => {
  const bytes = bundle(fixture());
  const { data } = importArchive(bytes, "删章");
  const project = data.books[1];
  project.chapters.splice(0, 1);
  project.index = 0;
  const first = exportArchive(data, bytes, false, true);
  const rows = table(first);
  assert.deepEqual(
    rows.map((r) => r.key),
    ["project:-1", "content:-12"],
  );
  assert.equal(rows[0].value.chapterCount, 1);
  assert.equal(rows[0].value.chapters[0].sortNo, 1);
  project.chapters.length = 0;
  const last = exportArchive(data, bytes, false, true);
  const [record] = table(last);
  assert.equal(record.value.chapterCount, 0);
  assert.equal(record.value.progress, 0);
  assert.equal(record.value.status, "wait");
  assert.equal(importArchive(last, "重开").studyCount, 0);
  assert.equal(unpack(last).lib.books.length, 1);
  assert.throws(() => projectZip(project), /没有章节/);
});

test("重拆中断和失败保留旧卡，进度只统计成功章节，续拆成功后清除旧状态", async () => {
  const original = bundle(fixture(-1, -11, "渡口", true));
  const { data } = importArchive(original, "首批");
  const b = data.books[1];
  assert.ok(plan(b).workbenchReview);
  for (const [i, state] of ["invalid", "pending"].entries()) {
    b.chapters[i].studyWork = { key: plan(b).items[i].key, state };
  }
  assert.equal(plan(b).workbenchReview, undefined);
  assert.throws(() => workbenchReportJob(b.name, plan(b)), /还没有已拆解/);
  const rows = studyRows(b.chapters, plan(b), [b.chapters[1]]);
  assert.deepEqual(
    rows.map((r) => r.state),
    ["失败", "拆解中"],
  );
  assert.deepEqual(matching(rows, "待拆", ""), []);
  assert.deepEqual(upcoming(rows), [rows[0]]);
  assert.equal(rows[1].resumable, false);
  const saved = exportArchive(data, original, false, true);
  const meta = table(saved)[0].value;
  assert.equal(meta.progress, 0);
  assert.equal(meta.status, "failed");
  assert.deepEqual(
    meta.chapters.map((c) => c.status),
    ["failed", "failed"],
  );
  const { tables, assets } = prepareDatabase(saved);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    for (const restored of [
      readProjects(projectZip(b))[0],
      importArchive(copy.bytes, "回读").data.books[1],
    ]) {
      const recovered = studyRows(restored.chapters, plan(restored));
      assert.deepEqual(
        recovered.map((r) => r.error),
        ["结果格式无效", "拆解中断，可重试"],
      );
      assert.ok(
        recovered.every((r) => r.done && r.resumable && r.state === "失败"),
      );
      assert.equal(plan(restored).items[1].retained.summary, "来信");
    }
  } finally {
    db.close();
  }
  const retry = importArchive(saved, "恢复").data;
  delete retry.books[1].chapters[0].studyWork;
  const partial = workbenchReportJob(b.name, plan(retry.books[1]));
  assert.deepEqual(partial.numbers, [1]);
  assert.ok(!partial.text.includes("第2章《灯1》"));
  const next = table(exportArchive(retry, saved, false, true));
  assert.equal(next[0].value.progress, 50);
  assert.equal(next[1].value.inkboatFailure, undefined);
  assert.equal(next[0].value.chapters[0].errorMessage, undefined);
});

test("整库历史只计本项目有效的 Agent 章节卡，区分工作台拆解，正文变化使索引失效", async () => {
  const rows = fixture();
  rows[0].value.updateTime = "";
  const data = unpack(bundle(rows));
  const record = (
    id,
    chapterId,
    status = "active",
    sourceRevision = undefined,
  ) => ({
    key: "card:breakdown:" + id + ":" + chapterId,
    value: {
      bookId: "breakdown:" + id,
      chapterId: String(chapterId),
      status,
      sourceRevision,
      card: { oneLine: "初入雾港", facts: ["索引专用文字"], payoffs:[{strength:4,type:"反转"}] },
    },
  });
  const active = record(
    -1,
    -11,
    "active",
    studyHash(JSON.stringify(["灯0", "潮水0\n云海"])),
  );
  const canonical = (records) =>
    new TextEncoder().encode(
      JSON.stringify({
        db: "ew-agent-canon",
        store: "records",
        keyPath: null,
        records,
      }),
    );
  const ns = "idb/agent-canon.json";
  data.files[ns] = canonical([
    active,
    record(-1, -12, "stale"),
    record(-2, -12),
    record(-1, -100),
  ]);
  const bytes = pack(data);
  const b = importArchive(bytes, "合成整库").data.books[1];
  const progress = (owner) => historyProgress(owner, plan(owner), [], false);
  assert.equal(progress(b).progress, "已生成 1/2 章的章节卡");
  assert.equal(progress(b).done, 1);
  assert.equal(progress(b).state, "失败");
  assert.equal(progress(b).updated, Date.parse(rows[0].value.createTime));
  assert.equal(b.chapters[0].agentPace.oneLine,"初入雾港");
  assert.equal(b.chapters[0].agentPace.payoffPeak,4);
  assert.equal(JSON.stringify(b).includes("索引专用文字"), false);
  b.chapters[0].body += "改稿";
  assert.equal(progress(b).indexed, 0);
  const { tables, assets } = prepareDatabase(bytes),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    const restored = importArchive(copy.bytes, "回读").data.books[1];
    assert.equal(progress(restored).indexed, 1);
    restored.chapters[0].title = "新题";
    assert.equal(progress(restored).indexed, 0);
  } finally {
    db.close();
  }
  for (const row of [
    record(-1, -11, "active", "旧指纹"),
    { ...active, value: { ...active.value, chapterId: "-12" } },
    { ...active, value: { ...active.value, bookId: "breakdown:-2" } },
  ]) {
    data.files[ns] = canonical([row]);
    assert.equal(
      progress(importArchive(pack(data), "过期").data.books[1]).indexed,
      0,
    );
  }
});
test("配方按项目与时间读取，软删除只写回匹配作者记录，原始私有字段不进入工作台",()=>{
 const data=unpack(bundle(fixture()));
 const path="idb/agent-author.json";
 const row=(id,createdAt,extra={})=>{
 const key="recipe:breakdown:"+id;
 return {key,value:{id:key,title:"配方"+createdAt,createdAt,steps:[{position:"起",tasks:"渡船",memo:"内部说明"}],private:"隐藏信息",...extra}};
 };
 const records=[row("-1:b",2),row("-1:a",1),row("-1:d",4,{deletedAt:9}),row("-2:b",5),row("-1:c",3,{bookId:"breakdown:-2"}),row("-1:x",8,{steps:[null]}),{key:"other",value:{note:"原样"}}];
 data.files[path]=new TextEncoder().encode(JSON.stringify({db:"ew-agent-author",store:"records",keyPath:null,records}));
 const bytes=pack(data);
 const d=importArchive(bytes,"配方回读").data;
 const recipes=d.books[1].studyProject.recipes;
 assert.deepEqual(recipes.map(r=>r.title),["配方1","配方2"]);
 assert.doesNotMatch(JSON.stringify(recipes),/内部说明|隐藏信息/);
 assert.deepEqual(unpack(exportArchive(d,bytes)).files[path],data.files[path]);
 recipes[0].deletedAt=42;
 const saved=exportArchive(decode(JSON.stringify(d)),bytes);
 records[1].value.deletedAt=42;
 assert.deepEqual(JSON.parse(text(unpack(saved).files[path])).records,records);
 assert.deepEqual(importArchive(saved,"再读").data.books[1].studyProject.recipes.map(r=>r.title),["配方2"]);
 recipes[0].id="recipe:breakdown:-2:b";
 assert.throws(()=>decode(JSON.stringify(d)),/配方/);
});
