import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, chapter } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { positionKey } from "../src/core/writingPosition.ts";
import {
  captureListening,
  resolveListening,
} from "../src/core/listeningPosition.ts";
import {
  importArchive,
  exportArchive,
  unpack,
  pack,
  digest,
} from "../src/exchange/archive.ts";
import {
  readListening,
  importedVisits,
} from "../src/exchange/listeningArchive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
const fingerprint = (s) => digest(new TextEncoder().encode(s));
function sample() {
  const data = initial(),
    b = data.books[0];
  b.name = "旧港";
  b.chapters[0].body = "昨天。";
  b.chapters[0].listened = true;
  b.chapters.push({
    ...chapter(2),
    title: "过河",
    body: "起来。下雨了。",
    listen: 3,
  });
  b.chapters.push({ ...chapter(3), body: "写到这里。" });
  b.index = 2;
  data.preferences.rate = 270;
  data.preferences.voice = "Meijia";
  const rows = [
    {
      book: 1,
      created: 0,
      index: 1,
      chapter: positionKey(b, b.chapters[1], fingerprint),
      time: Date.now(),
      body: true,
    },
  ];
  return {
    data,
    snapshot: {
      rows,
      options: {
        continuous: false,
        gap: 2000,
        title: true,
        sleepDefault: "30 分钟",
      },
      audio: { speed: 1.5, pitch: 0.8, volume: 0.3, cache: false },
      fingerprint,
    },
  };
}
const save = (data, snapshot, source) =>
  exportArchive(
    data,
    source,
    true,
    true,
    undefined,
    undefined,
    true,
    undefined,
    null,
    snapshot,
  );
test("标题、首句、重名句、空章、改稿后的句子与原始 UTF-16 断点", () => {
  const c = { title: "渡口", body: "第一句。第一句。\n\n第三句。", listen: 0 };
  const heading = captureListening(c, false, true),
    first = captureListening(c, true, true);
  assert.equal(heading.charOffset, first.charOffset);
  assert.equal(resolveListening(c, heading, true).body, false);
  assert.equal(resolveListening(c, first, true).body, true);
  c.listen = 4;
  const second = captureListening(c, true, true);
  assert.equal(resolveListening(c, second, true).offset, 4);
  c.body = "  \u200b新句。\r\n\r\n\r\n\u3000第一句。";
  assert.equal(
    resolveListening(c, second, true).offset,
    c.body.indexOf("第一句"),
  );
  assert.equal(resolveListening({ ...c, body: " " }, first, true), undefined);
  c.body = "甲".repeat(120) + "，\r\n下一段。";
  c.listen = c.body.indexOf("下一段");
  const next = captureListening(c, true, true);
  assert.equal(next.segmentIndex, 2);
  assert.equal(next.snippet, "下一段。");
  assert.equal(resolveListening(c, next, true).offset, c.listen);
});
test("整库 ZIP 和独立 SQLite 复原播放设置、完成标记与听书进度，写作指针不移动", async () => {
  const { data, snapshot } = sample(),
    zip = save(data, snapshot);
  const { tables, assets } = prepareDatabase(zip),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    for (const bytes of [zip, copy.bytes]) {
      const r = importArchive(bytes, "sample"),
        b = r.data.books[0];
      assert.equal(b.index, 2);
      assert.equal(b.chapters[0].listened, true);
      assert.equal(b.chapters[0].listen, 0);
      assert.equal(b.chapters[1].listen, 3);
      assert.equal(r.listening.visits[0].index, 1);
      assert.deepEqual(r.listening.playback.options, snapshot.options);
      assert.deepEqual(r.listening.playback.audio, snapshot.audio);
      assert.equal(r.data.preferences.rate, 270);
      assert.equal(r.data.preferences.voice, "Meijia");
    }
  } finally {
    db.close();
  }
});
test("两份同名 ZIP 合并后最近听书与两个断点均指向各自的作品和章节", () => {
  const { data, snapshot } = sample(),
    zip = save(data, snapshot);
  const a = importArchive(zip, "one"),
    b = importArchive(zip, "two");
  appendLibrary(a.data, b.data);
  const rows = [
    ...importedVisits(b.listening, b.data.books, fingerprint),
    ...importedVisits(a.listening, a.data.books.slice(0, 1), fingerprint),
  ];
  assert.notEqual(rows[0].chapter, rows[1].chapter);
  a.data.books[1].chapters[1].listen = 0;
  const archives = a.data.books.map((_, index) =>
    save({ ...a.data, index }, { ...snapshot, rows }, zip),
  );
  const merged = combineArchives(archives),
    out = importArchive(merged, "merged");
  assert.equal(out.listening.visits.length, 2);
  assert.equal(out.listening.visits[0].owner, 1);
  assert.deepEqual(
    out.data.books.map((b) => b.chapters[1].listen),
    [3, 0],
  );
  assert.deepEqual(
    out.data.books.map((b) => b.chapters[0].listened),
    [true, true],
  );
  const { settings, lib } = unpack(merged);
  assert.equal(settings["ew-listening-last-book"], String(lib.books[1].id));
  for (const [id, point] of Object.entries(
    JSON.parse(settings["ew-listening-positions"]),
  )) {
    assert.equal(String(point.bookId), id);
    assert.equal(
      String(lib.chapters.find((c) => c.id === point.chapterId).bookId),
      id,
    );
  }
});
test("过期、跨书和无效断点无法错误激活，来源包普通导出保留未知配置", () => {
  const { data, snapshot } = sample(),
    pkg = unpack(save(data, snapshot));
  const id = pkg.lib.books[0].id;
  const points = JSON.parse(pkg.settings["ew-listening-positions"]);
  delete pkg.files["local-storage.json"];
  delete pkg.settings["ew-listening-last-book"];
  pkg.settings["ew-listening-settings"] = JSON.stringify({
    engine: "cloud",
    unknown: "opaque",
    voiceName: "no-such-voice",
  });
  for (const patch of [
    { bookId: 9999 },
    { updatedAt: 1 },
    { chapterId: 9999 },
  ]) {
    pkg.settings["ew-listening-positions"] = JSON.stringify({
      [id]: { ...points[id], ...patch },
    });
    const zip = pack(pkg),
      r = importArchive(zip, "bad");
    assert.equal(r.listening.visits.length, 0);
    assert.equal(r.listening.playback.cloud, true);
    assert.equal(r.listening.playback.preferences.voice, undefined);
    assert.equal(r.data.books[0].chapters[1].listen, 0);
    assert.equal(
      unpack(exportArchive(r.data, zip)).settings["ew-listening-settings"],
      pkg.settings["ew-listening-settings"],
    );
  }
  assert.equal(
    readListening({ "ew-listening-settings": "[" }, []).playback,
    undefined,
  );
});
