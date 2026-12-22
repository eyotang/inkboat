import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  captureVersion,
  restore,
  snapshot,
  write,
  chapter,
  decode,
  initial,
  replace,
} from "../src/core/library.ts";
import {
  captureDue,
  sortedVersions,
  versionTime,
  versionWords,
} from "../src/core/chapterVersions.ts";
import { historyDiff } from "../src/core/historyDiff.ts";
import {
  unpack,
  pack,
  exportArchive,
  importArchive,
} from "../src/exchange/archive.ts";
import { singleBook, readTransfer, legacy } from "../src/exchange/legacy.ts";
import {
  databaseStatements,
  prepareDatabase,
  readDatabase,
  verifyDatabase,
} from "../src/exchange/database.ts";
const at = Date.parse("2026-12-20T00:00:00Z");
const body = "灯塔".repeat(25);
const round = (d) => decode(JSON.stringify(d));
test("停笔首版按非空白 50 字，后续增减 200 字或 5 分钟，跨重启保持基线和保留份数", () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  assert.equal(lib.preferences.copies, 20);
  lib.preferences.copies = 2;
  assert.equal(versionWords(" 🌙\t。"), 3);
  c.body = body.slice(1) + "    \t\r\n";
  assert.equal(captureVersion(c, at, 2), false);
  c.body = body;
  assert.equal(captureVersion(c, at, 2), true);
  assert.deepEqual(c.versionMeta[0], {
    title: "第1章",
    remark: "本地自动快照",
    createdAt: at,
    remoteVersion: 0,
    source: "local",
  });
  const loaded = round(lib),
    draft = loaded.books[0].chapters[0];
  assert.equal(loaded.preferences.copies, 2);
  draft.body += "船".repeat(199);
  assert.equal(captureVersion(draft, at + 299999, 2), false);
  draft.body += "灯";
  assert.equal(captureVersion(draft, at + 299999, 2), true);
  draft.body = body;
  assert.equal(captureVersion(draft, at + 300000, 2), true);
  draft.body += "风";
  assert.equal(captureVersion(draft, at + 599999, 2), false);
  assert.equal(captureVersion(draft, at + 600000, 2), true);
  assert.deepEqual(draft.history, [body + "风", body]);
  assert.deepEqual(
    draft.versionMeta.map((v) => v.createdAt),
    [at + 600000, at + 300000],
  );
  assert.equal(draft.formats.length, 2);
  draft.body = " \t";
  assert.equal(captureDue(draft, at + 900000), false);
});
test("短稿不留单字碎片，显式保护、手工保存和恢复仍保留原来正文及排版", () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  write(c, "甲", new Date(at));
  write(c, "甲乙", new Date(at + 61000));
  assert.deepEqual(c.history, []);
  replace(c, "甲", "丙");
  assert.deepEqual(c.history, ["甲乙"]);
  c.formatted = {
    body: c.body,
    doc: { type: "doc", content: [{ type: "paragraph" }] },
  };
  c.title = "海雾";
  snapshot(c, "手动快照", at + 70000);
  c.title = "渡口";
  c.body = "新章".repeat(120);
  c.formatted = c.rich = null;
  assert.equal(restore(c, 0, at + 80000), true);
  assert.equal(c.body, "丙乙");
  assert.equal(c.title, "海雾");
  assert.deepEqual(c.rich, c.formats[1].doc);
  assert.equal(c.versionMeta[0].remark, "历史恢复前快照");
  assert.equal(c.history[0], "新章".repeat(120));
  assert.equal(c.history[1], "丙乙");
  const back = round(lib).books[0].chapters[0];
  back.body += "舟";
  assert.equal(captureDue(back, at + 81000), false);
  assert.equal(restore(back, 0), true);
  assert.equal(back.title, "渡口");
  assert.equal(back.body, "新章".repeat(120));
});
test("反复回退仍有上限，保留最早选中的版本和恢复前正文", () => {
  const c = chapter(1);
  c.body = "当前";
  c.history = ["较新", "最早"];
  assert.equal(restore(c, 1, at, 2), true);
  assert.equal(c.body, "最早");
  assert.deepEqual(c.history, ["当前", "最早"]);
  for (let i = 0; i < 100; i++) {
    assert.equal(restore(c, 0, at + i + 1, 2), true);
    assert.equal(c.history.length, 2);
    assert.equal(c.versionMeta.length, 2);
    assert.equal(c.formats.length, 2);
  }
  assert.equal(c.body, "最早");
  assert.deepEqual(c.history, ["当前", "最早"]);
});
test("全书替换前即使已有同文自动快照，也能区分本次操作与先前稿件", () => {
  const c = chapter(1);
  c.body = body;
  assert.equal(captureVersion(c, at), true);
  assert.equal(snapshot(c, "全书替换前", at + 5000, 2), true);
  assert.deepEqual(
    c.versionMeta.map((r) => r.remark),
    ["全书替换前", "本地自动快照"],
  );
  assert.deepEqual(
    c.versionMeta.map((r) => r.createdAt),
    [at + 5000, at],
  );
  assert.deepEqual(c.history, [body, body]);
});
test("按正文版本号及时间排序，缺失时间保持未知，失效索引不覆写", () => {
  const c = chapter(1);
  c.body = "当前";
  c.history = ["第三", "第一", "第二", "旧版"];
  c.versionMeta = [
    { remoteVersion: 1, createdAt: at + 1000 },
    { remoteVersion: 2, createdAt: at },
    { remoteVersion: 2, createdAt: at - 1 },
    null,
  ];
  assert.deepEqual(
    sortedVersions(c).map((v) => v.index),
    [1, 2, 0, 3],
  );
  assert.equal(versionTime(undefined), "时间未知");
  assert.equal(versionTime(0), "时间未知");
  assert.equal(restore(c, 8), false);
  assert.equal(c.body, "当前");
  restore(c, sortedVersions(c)[0].index);
  assert.equal(c.body, "第一");
  assert.equal(c.versionMeta.length, c.history.length);
  const data = initial();
  data.books[0].chapters[0] = c;
  for (const bad of [
    { createdAt: -1 },
    { remoteVersion: "2" },
    { modelCode: 4 },
    { reviewSnapshot: { issues: [42] } },
  ]) {
    c.versionMeta[0] = bad;
    assert.throws(() => round(data), /历史版本/);
  }
});
test("行与字的双层差异不拆分表情，保留相同行及空行，长文按界限退回整行", () => {
  const rows = historyDiff(
    "同一章\r\n苏🌙望海。\n\n归港",
    "同一章\n苏🌟望海。\n开船\n\n归港",
  );
  assert.deepEqual(
    rows.map((r) => [r.type, r.oldLine, r.newLine]),
    [
      ["same", 1, 1],
      ["removed", 2, undefined],
      ["added", undefined, 2],
      ["added", undefined, 3],
      ["same", 3, 4],
      ["same", 4, 5],
    ],
  );
  assert.deepEqual(
    rows[1].segments.filter((v) => v.changed),
    [{ text: "🌙", changed: true }],
  );
  assert.deepEqual(
    rows[2].segments.filter((v) => v.changed),
    [{ text: "🌟", changed: true }],
  );
  assert.equal(historyDiff("海", "舟")[0].segments, undefined);
  assert.equal(
    historyDiff("甲".repeat(501), "甲".repeat(500))[0].segments,
    undefined,
  );
  assert.equal(
    historyDiff("甲\n".repeat(6000), "乙\n".repeat(6000)).length,
    12001,
  );
  assert.deepEqual(historyDiff("一样", "一样"), []);
});
test("单书、整库 ZIP、原包回写及 SQLite 记录正文版本、时间、审核和旧快照，不插入重复记录", async () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  c.versionBase = 2;
  c.body = body;
  c.title = "旧灯";
  captureVersion(c, at);
  c.versionMeta[0].modelCode = "fixture";
  c.versionMeta[0].reviewSnapshot = {
    requiresAction: true,
    issues: [{ message: "核对潮汐", blocking: true }],
  };
  c.body = "现稿";
  c.title = "灯塔";
  const copy = readTransfer(JSON.stringify(singleBook(lib.books[0]))).books[0]
    .chapters[0];
  assert.deepEqual(copy.versionMeta, c.versionMeta);
  const source = unpack(exportArchive(lib));
  assert.equal(source.w.versions[0].createdAt, at);
  source.w.versions[0].unknown = "保留";
  const bytes = pack(source),
    before = bytes.slice();
  const data = importArchive(bytes, "a").data,
    d = data.books[0].chapters[0];
  assert.deepEqual(d.versionMeta, c.versionMeta);
  assert.equal(d.versionBase, 2);
  assert.equal(restore(d, 0, at + 1000), true);
  const saved = exportArchive(data, bytes),
    back = unpack(saved);
  assert.deepEqual(bytes, before);
  assert.equal(back.w.versions.length, 2);
  assert.equal(back.w.versions[0].unknown, "保留");
  assert.equal(back.w.versions[1].createdAt, at + 1000);
  assert.equal(back.w.versions[1].remark, "历史恢复前快照");
  const { tables, assets } = prepareDatabase(saved);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    await verifyDatabase(query, tables);
    const reread = importArchive(
      (await readDatabase(query, assets)).bytes,
      "b",
    ).data;
    const old = await legacy(query, "legacy");
    for (const archived of [reread, old]) {
      const ch = archived.books[0].chapters[0];
      assert.deepEqual(ch.versionMeta, d.versionMeta);
      assert.deepEqual(ch.history, ["现稿", body]);
      assert.equal(ch.versionBase, 2);
      assert.equal(ch.title, "旧灯");
    }
  } finally {
    db.close();
  }
});
test("同文旧快照缺标题时回退仍可从主库找回改名前的章名和时间", () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  c.body = "同一份正文";
  c.title = "回潮";
  c.history = [c.body, c.body];
  c.versionMeta = [null, { title: "旧港", createdAt: at - 1 }];
  assert.equal(restore(c, 1, at, 2), true);
  const saved = round(lib).books[0].chapters[0];
  assert.equal(saved.title, "旧港");
  assert.equal(saved.versionMeta[0].remark, "历史恢复前快照");
  assert.equal(saved.versionMeta[0].createdAt, at);
  assert.equal(restore(saved, 0, at + 1), true);
  assert.equal(saved.title, "回潮");
  assert.equal(saved.body, "同一份正文");
});
