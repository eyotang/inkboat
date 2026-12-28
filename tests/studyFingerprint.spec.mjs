import {
  studyRows,
  batchCaption,
  selectionLabel,
} from "../src/core/studyWork.ts";
import { studyPlan } from "../src/core/report.ts";
import { studyImportSummary } from "../src/core/studyImport.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, decode } from "../src/core/library.ts";
import { readDocument, readStudyDocument } from "../src/exchange/documents.ts";
import { stageStudySource, existingStudy, inspectStudy } from "../src/core/studyImport.ts";
import {
  fileFingerprint,
  currentFingerprint,
} from "../src/core/studyFingerprint.ts";
import {
  studyHash as hash,
  projectZip,
  readProjects,
} from "../src/exchange/breakdown.ts";
import {
  studyFile,
  projectRows,
  readStudyTable,
  encodeStudies,
  mergeStudies,
} from "../src/exchange/studyArchive.ts";
import {
  exportArchive,
  importArchive,
  unpack,
} from "../src/exchange/archive.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";

const md = "# 第一章 渡口\n**江水**\n# 第二章 回声\n晚霞";
const plain = "第一章 渡口\n江水\n第二章 回声\n晚霞";
const read = (name, text) => readDocument(name, new TextEncoder().encode(text));
function make(name = "江上.md", text = md) {
  const b = read(name, text);
  Array.from(stageStudySource(b, fileFingerprint(b, name, hash)));
  return b;
}
function find(books, name, text) {
  const b = read(name, text);
  return existingStudy(books, b, (x) => x.runs.length, {
    hash,
    fingerprint: fileFingerprint(b, name, hash),
  });
}
test("逐章严格匹配，格式和空白不得猜配，改稿、改名和移动章节使旧指纹失效", () => {
  const a = make(),
    b = make("校对.txt", plain.replace("江水", "江 水"));
  b.runs.push({});
  assert.equal(find([b, a], "原作.txt", plain), undefined);
  assert.equal(find([b], "修订.txt", plain), undefined);
  assert.equal(find([b, a], "江上.md", md), a);
  const saved = a.studyProject.fingerprint;
  a.name = "改名";
  assert.equal(currentFingerprint(a, hash), undefined);
  a.name = "江上";
  a.chapters.reverse();
  assert.equal(find([a], "原作.txt", plain), undefined);
  a.chapters.reverse();
  assert.deepEqual(currentFingerprint(a, hash), saved);
  a.chapters[1].body += "续写";
  assert.equal(find([a], "江上.md", md), undefined);
  assert.equal(projectRows(a)[0].value.sourceHash, null);
});
test("同名旧项目连写章题需核对，跨书名不猜测旧版映射", () => {
  const a = make("江上.txt", plain);
  delete a.studyProject.fingerprint;
  a.chapters = [
    { ...a.chapters[0], title: "第一章 渡口", body: "江水\n第二章 回声\n晚霞" },
  ];
  assert.equal(find([a], "江上.md", md), undefined);
  a.chapters[0].title = "旧目录";
  a.chapters[0].body = plain;
  assert.equal(find([a], "江上.md", md), undefined);
  assert.deepEqual(inspectStudy([a], read("江上.md", md)).review, [a]);
  assert.equal(find([a], "别册.md", md), undefined);
});
test("项目 ZIP 保留原始 Markdown 和指纹，目录换号后重算版本，原文改动不认旧版本", () => {
  const a = make(),
    b = make("别册.md", md + "。");
  const [copy] = readProjects(projectZip(a));
  assert.equal(find([copy], "新名.txt", plain), undefined);
  assert.equal(find([copy], "江上.md", md), copy);
  assert.equal(copy.chapters.map((c) => c.body).join(""), md);
  b.chapters[0].studyChapterId = a.chapters[0].studyChapterId;
  const files = { [studyFile]: encodeStudies(projectRows(a)) };
  mergeStudies(files, { [studyFile]: encodeStudies(projectRows(b)) });
  const [first, second] = readStudyTable(files[studyFile]);
  assert.notEqual(
    first.chapters[0].studyChapterId,
    second.chapters[0].studyChapterId,
  );
  assert.equal(find([first, second], "校对版.txt", plain + "。"), undefined);
  const records = projectRows(a);
  records[0].value.chapters[0].title = "新标题";
  assert.equal(
    readStudyTable(encodeStudies(records))[0].studyProject.fingerprint,
    undefined,
  );
  const altered = projectRows(a);
  altered[1].value.paragraphs = ["改过的正文"];
  assert.equal(
    readStudyTable(encodeStudies(altered))[0].studyProject.fingerprint,
    undefined,
  );
});
test("带原始元数据的整库和 SQLite 往返可识别同书，修订后不从底包恢复旧指纹", async () => {
  const lib = initial(),
    a = make();
  a.localBookId = 2;
  lib.lastBookId = 2;
  lib.books.push(a);
  const original = exportArchive(decode(JSON.stringify(lib)));
  const { tables, assets } = prepareDatabase(original),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const { bytes } = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    const loaded = importArchive(bytes, "回读").data;
    const restored = loaded.books.find((b) => b.studySource);
    assert.ok(restored);
    assert.equal(find(loaded.books, "江上.md", md), restored);
    assert.equal(find(loaded.books, "新书名.txt", plain), undefined);
    restored.chapters[0].body += "修订";
    const changed = exportArchive(loaded, bytes, false, true);
    const table = JSON.parse(
      new TextDecoder().decode(unpack(changed).files[studyFile]),
    );
    const row = table.records.find((r) => r.key.startsWith("project:")).value;
    assert.equal(row.sourceHash, null);
    assert.equal(row.normalizedHashV2, null);
    assert.equal(
      find(importArchive(changed, "新批次").data.books, "新书名.txt", plain),
      undefined,
    );
  } finally {
    db.close();
  }
});

test("原版项目的指纹可读取，过期目录和未更新目录的正文编辑均阻止旧指纹回流", () => {
  const row = {
    id: 7,
    title: "渔火",
    author: "",
    updateTime: "2026-01-01T00:00:00Z",
    chapters: [
      { id: 19, sortNo: 1, status: "wait", title: "第一章 风", wordCount: 2 },
    ],
    sourceHash: hash("序页\n第一章 风\n白帆"),
    contentHash: hash("第一章风白帆"),
    normalizedHashV2: hash("第一章风白帆"),
  };
  row.fingerprintVersion = hash(
    JSON.stringify([row.title, row.chapters, row.updateTime]),
  );
  const body = { projectId: 7, chapterId: 19, paragraphs: ["白帆"] };
  const load = () =>
    readStudyTable(
      encodeStudies([
        { key: "project:7", value: row },
        { key: "content:19", value: body },
      ]),
    )[0];
  const first = load();
  assert.equal(currentFingerprint(first, hash).sourceHash, row.sourceHash);
  assert.equal(find([first], "渡口.txt", "第一章 风\n白帆"), undefined);
  body.paragraphs = ["江船"];
  assert.equal(currentFingerprint(load(), hash), undefined);
  body.paragraphs = ["白帆"];
  row.updateTime = "2026-01-02T00:00:00Z";
  assert.equal(currentFingerprint(load(), hash), undefined);
});
test("拆书存档分离章题和正文，复用旧项目与新项目均不改写原记录", () => {
  const raw = new TextEncoder().encode(md);
  const { value, fingerprint } = readStudyDocument(
    "《江上》（完本）.md",
    raw,
    hash,
  );
  Array.from(stageStudySource(value, fingerprint));
  const old = make();
  const resolve = (b) =>
    existingStudy([b], value, () => 0, { fingerprint, hash });
  assert.equal(resolve(old), undefined);
  assert.equal(old.chapters.map((c) => c.body).join(""), md);
  const [copy] = readProjects(projectZip(value));
  assert.equal(copy.name, "江上");
  assert.deepEqual(
    copy.chapters.map((c) => [c.title, c.body]),
    [
      ["第一章 渡口", "江水"],
      ["第二章 回声", "晚霞"],
    ],
  );
  assert.equal(resolve(copy), copy);
  assert.equal(
    copy.studyProject.fingerprint.sourceHash,
    fingerprint.sourceHash,
  );
  assert.equal(find([copy], "渡口.txt", plain), undefined);
});
test("拆书无标题按段，分割点保护生僻字，目录空章、超长空白及章节上限报错", () => {
  const read = (text) =>
    readStudyDocument("夜航.txt", new TextEncoder().encode(text), hash).value;
  assert.equal(read("明月").chapters[0].title, "第 1 段");
  const text = "水".repeat(4999) + "𠀀" + "岸".repeat(5);
  const parts = read(text).chapters;
  assert.equal(parts.length, 2);
  assert.ok(parts.every((c) => c.body.isWellFormed()));
  assert.equal(parts.map((c) => c.body).join(""), text);
  assert.throws(() => read("第一章\n第二章"), /章节数量/);
  assert.throws(
    () => read("第一章\n风" + " ".repeat(120000) + "云"),
    /章节过长/,
  );
  assert.throws(() => read("第一章\n水\n".repeat(20001)), /章节数量/);
});
test("导入总字数、批量估算、确认和项目交换按非空白 Unicode 字符计数", () => {
  const { value, fingerprint } = readStudyDocument(
    "舟.txt",
    new TextEncoder().encode("第一章\n𠀀 字\n\n第二章\n　舟 🛶"),
    hash,
  );
  Array.from(stageStudySource(value, fingerprint));
  const rows = studyRows(value.chapters, studyPlan(value, hash));
  assert.equal(studyImportSummary(value, "待拆").stats[0][1], "4 字");
  assert.equal(batchCaption(rows).summary, "本次将拆 2 章 · 约 4 字");
  assert.equal(selectionLabel(rows), "第1、2章 · 共 4 字");
  const meta = projectRows(value)[0].value;
  assert.equal(meta.wordCount, 4);
  assert.deepEqual(
    meta.chapters.map((c) => c.wordCount),
    [2, 2],
  );
});
