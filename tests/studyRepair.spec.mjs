import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter, decode, initial } from "../src/core/library.ts";
import { prepareRepair } from "../src/core/studyRepair.ts";
import { studyRevision } from "../src/core/studyFingerprint.ts";
import { newStudyProject } from "../src/core/studyCheckpoint.ts";
import {
  studyHash,
  projectZip,
  readProjects,
} from "../src/exchange/breakdown.ts";
import {
  readStudyTable,
  projectRows,
  encodeStudies,
} from "../src/exchange/studyArchive.ts";
import { studyPlan } from "../src/core/report.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";
function legacy() {
  const b = book(1);
  b.name = "白露渡";
  b.studySource = true;
  b.studyProject = { ...newStudyProject(), id: -8 };
  b.chapters = ["第一章 离岸", "第三章 归客", "第三章 归客"].map(
    (title, i) => ({
      ...chapter(i + 1),
      title,
      body: i ? "风起" : "船离岸。\n第二章 谁在岸上？\n灯影摇动。",
      studyChapterId: -10 - i,
    }),
  );
  const rows = projectRows(b, true);
  delete rows[0].value.parserVersion;
  return readStudyTable(encodeStudies(rows))[0];
}
function finish(b) {
  const gen = prepareRepair(b, studyHash, new Set());
  let row = gen.next();
  while (!row.done) row = gen.next();
  return row.value;
}
test("旧分章器遗漏的问号章名单独成章，重复正文按目录逐一复用，原稿和历史随整库恢复", () => {
  const b = legacy();
  b.index = 2;
  const meta = b.studyProject;
  meta.fingerprint = {
    revision: studyRevision(b, studyHash),
    sourceHash: studyHash("原文件"),
  };
  for (const { key, chapter: c, number } of studyPlan(b, studyHash).items) {
    c.studyId = number;
    c.agentPace = {
      key,
      oneLine: "旧卡" + number,
      payoffPeak: 0,
      payoffCount: 0,
      payoffTypes: [],
      info: 0,
    };
    b.runs.push({
      task: "拆解",
      study: key,
      studyId: number,
      output: "旧分析" + number,
      time: number,
      model: "test",
      applied: false,
      inputTokens: 0,
      outputTokens: 0,
    });
  }
  const old = JSON.stringify(b);
  const result = finish(b);
  assert.equal(old, JSON.stringify(b));
  assert.equal(result.reused, 2);
  assert.equal(result.changed, true);
  const { chapters, index, studyProject } = result;
  assert.equal(chapters[2], b.chapters[1]);
  assert.equal(chapters[3], b.chapters[2]);
  assert.equal(index, 3);
  assert.equal(chapters[1].title, "第二章 谁在岸上？");
  assert.equal(chapters[1].body, "灯影摇动。");
  assert.ok(!chapters[0].agentPace && !chapters[1].agentPace);
  assert.equal(
    studyProject.fingerprint.sourceHash,
    meta.fingerprint.sourceHash,
  );
  Object.assign(b, { chapters, index, studyProject });
  assert.deepEqual(
    studyPlan(b, studyHash).items.map((r) => r.output),
    [undefined, undefined, "旧分析2", "旧分析3"],
  );
  const d = initial();
  delete d.starterId;
  d.books = [b];
  b.localBookId = 1;
  d.lastBookId = 1;
  const copy = decode(JSON.stringify(d)).books[0];
  const snapshot = JSON.parse(copy.studyProject.repairHistory);
  assert.equal(snapshot.catalog.length, 3);
  assert.equal(snapshot.removed[0].agentPace.oneLine, "旧卡1");
  assert.equal(
    snapshot.removed[0].body,
    "船离岸。\n第二章 谁在岸上？\n灯影摇动。",
  );
  assert.equal(projectRows(b)[0].value.parserVersion, 2);
  assert.equal(
    readProjects(projectZip(b))[0].studyProject.legacyParser,
    undefined,
  );
  const restored = importArchive(exportArchive(d), "修复测试").data.books.find(
    (x) => x.studySource,
  );
  assert.equal(restored.studyProject.repairHistory, studyProject.repairHistory);
  assert.throws(() => finish(b), /无需修复/);
});
test("中途停止保留原书，目录未变则复用所有对象，无可读正文拒绝提交", () => {
  const b = legacy();
  b.chapters.shift();
  const before = JSON.stringify(b);
  const work = prepareRepair(b, studyHash, new Set());
  work.next();
  work.return();
  assert.equal(JSON.stringify(b), before);
  const r = finish(b);
  assert.equal(r.changed, false);
  assert.equal(r.reused, 2);
  b.chapters[0].step = {};
  assert.throws(() => finish(b), /逐章队列/);
  b.chapters = [];
  assert.throws(() => finish(b), /章节数量无效/);
});
test("整库修复保留原项目与失效正文，标记移除旧卡和事实，重复导出不再增加快照", async () => {
  const { studyFile, restoreStudies, writeStudies } = await import(
    "../src/exchange/studyArchive.ts"
  );
  const b = legacy(),
    rows = projectRows(b, true);
  const path = "idb/agent-canon.json",
    bid = "breakdown:-8";
  const entries = [-10, -11].flatMap((n) => [
    {
      key: "card:" + bid + ":" + n,
      value: {
        chapterId: String(n),
        bookId: bid,
        status: "active",
        card: { oneLine: "旧卡" + n },
      },
    },
    {
      key: "fact:" + bid + ":" + n,
      value: { firstChapter: String(n), status: "active" },
    },
  ]);
  const files = {
    [studyFile]: encodeStudies(rows),
    [path]: new TextEncoder().encode(
      JSON.stringify({
        db: "ew-agent-canon",
        store: "records",
        records: entries,
      }),
    ),
  };
  const [copy] = restoreStudies(files).projects;
  const { chapters, index, studyProject } = finish(copy);
  Object.assign(copy, { chapters, index, studyProject });
  for (let i = 0; i < 2; i++) {
    writeStudies(files, [copy]);
    const records = JSON.parse(
      new TextDecoder().decode(files[studyFile]),
    ).records;
    assert.deepEqual(
      records.filter((r) => r.key.startsWith("repair:")).map((r) => r.value),
      [JSON.parse(JSON.stringify(rows[0].value))],
    );
    assert.deepEqual(
      records.find((r) => r.key === "content:-10").value.paragraphs,
      rows[1].value.paragraphs,
    );
    assert.deepEqual(
      JSON.parse(new TextDecoder().decode(files[path])).records.map(
        (r) => r.value.status,
      ),
      ["removed", "removed", "active", "active"],
    );
    const back = restoreStudies(files).projects[0];
    assert.equal(back.chapters[2].agentPace.oneLine, "旧卡-11");
    assert.equal(back.chapters[1].agentPace, undefined);
  }
});
