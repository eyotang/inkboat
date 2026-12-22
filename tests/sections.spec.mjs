import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  chapter,
  decode,
  createVolume,
  snapshot,
  write,
} from "../src/core/library.ts";
import {
  recycleSection,
  renameSection,
  restoreSection,
  sectionAt,
} from "../src/core/sections.ts";
import { claimStudy } from "../src/core/report.ts";
import { readTransfer, singleBook } from "../src/exchange/legacy.ts";
import {
  exportArchive,
  importArchive,
  unpack,
} from "../src/exchange/archive.ts";
import {
  loadIncrement,
  saveIncrement,
} from "../src/persistence/incremental.ts";
import { createHash } from "node:crypto";

const rich = (text) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text, marks: [{ type: "bold" }] }],
    },
  ],
});
function sample() {
  const data = initial(),
    b = data.books[0],
    c = b.chapters[0];
  c.formatted = { body: "初雪", doc: rich("初雪") };
  c.body = "初雪";
  c.rich = c.formatted.doc;
  snapshot(c);
  write(c, "初雪又至");
  c.listen = 2;
  c.bookmark = 3;
  c.agentKey = 1;
  c.studyId = 1;
  b.chapters.push(
    { ...chapter(2), body: "海风" },
    { ...chapter(3), volume: "次卷", body: "梨花" },
  );
  return data;
}

test("撤销删除恢复完整富文本、历史、输入账目和原次序，跨重启、增量备份及同名章不覆盖", async () => {
  const data = sample(),
    b = data.books[0],
    c = b.chapters[0];
  const original = structuredClone(c);
  const item = sectionAt(b, "chapter", 0);
  assert.equal(recycleSection(b, item), "");
  assert.equal(b.chapters[0].body, "海风");
  b.chapters[0].title = c.title;
  assert.equal(claimStudy(b, b.chapters[0]), 2);
  assert.equal(recycleSection(b, item), "目录已变化，请重新选择");
  const files = new Map();
  const disk = {
    fingerprint: (v) => createHash("sha256").update(v).digest("hex"),
    readText: async (k) => files.get(k),
    atomic: async (k, v) => files.set(k, v),
  };
  await saveIncrement(disk, "tmp", 1, JSON.stringify(data));
  const next = decode(await loadIncrement(disk, "tmp", 1)).books[0],
    removed = next.sectionTrash[0];
  assert.equal(restoreSection(next, removed), true);
  assert.equal(restoreSection(next, removed), false);
  assert.deepEqual(next.chapters[0], original);
  assert.equal(next.chapters[1].body, "海风");
});
test("带相同标题与不同原卷 ID 的分卷，改名、回收、冲突恢复后顺序和标识保留", () => {
  const data = readTransfer(
    JSON.stringify({
      version: 1,
      book: { id: 17, title: "雪夜" },
      volumes: [
        { id: 51, title: "雪" },
        { id: 52, title: "雪" },
        { id: 53, title: "晴" },
      ],
      chapters: [
        { id: 61, volumeId: 51, title: "早", textContent: "清晨" },
        { id: 62, volumeId: 52, title: "晚", textContent: "夜晚" },
      ],
    }),
  );
  const b = data.books[0];
  assert.equal(
    renameSection(b, sectionAt(b, "volume", 0), " 晴 "),
    "已有同名分卷，请换一个卷名",
  );
  assert.equal(renameSection(b, sectionAt(b, "volume", 0), "山"), "");
  assert.deepEqual(
    singleBook(b).chapters.map((c) => c.volumeId),
    ["51", "52"],
  );
  assert.deepEqual(
    singleBook(b).volumes.map((v) => v.title),
    ["山", "山", "晴"],
  );
  assert.equal(recycleSection(b, sectionAt(b, "volume", 0)), "");
  assert.deepEqual(
    singleBook(b).volumes.map((v) => v.title),
    ["晴"],
  );
  assert.equal(createVolume(b, "山"), true);
  assert.equal(createVolume(b, "山（恢复）"), true);
  const next = decode(JSON.stringify(data)).books[0];
  assert.equal(restoreSection(next, next.sectionTrash[0]), true);
  const transfer = singleBook(next);
  assert.deepEqual(
    transfer.chapters.map((c) => c.volumeId),
    ["51", "52"],
  );
  assert.deepEqual(
    transfer.volumes.map((v) => v.title),
    ["山（恢复 2）", "山（恢复 2）", "晴", "山", "山（恢复）"],
  );
});
test("ZIP 软删除并重导恢复原卷章 ID、版本与格式，原包不变", () => {
  const source = exportArchive(sample());
  const data = importArchive(source, "one").data,
    b = data.books[0];
  const original = unpack(source).lib;
  const c = b.chapters[0];
  write(c, "初雪又至。");
  const history = structuredClone(c.formats);
  assert.equal(renameSection(b, sectionAt(b, "volume", 0), "寒山"), "");
  assert.equal(recycleSection(b, sectionAt(b, "volume", 0)), "");
  const snapshot = JSON.stringify(data);
  const zip = exportArchive(data, source);
  assert.equal(JSON.stringify(data), snapshot);
  const hidden = unpack(zip);
  assert.ok(hidden.lib.volumes[0].deletedAt);
  assert.equal(hidden.lib.volumes[0].title, "寒山");
  assert.equal(hidden.lib.chapters.filter((c) => c.deletedAt).length, 2);
  assert.equal(
    hidden.w.chapters.find((r) => r.chapterId === original.chapters[0].id)
      .textContent,
    "初雪又至。",
  );
  const again = importArchive(zip, "two").data;
  const book = again.books[0];
  assert.equal(book.chapters.length, 1);
  assert.equal(book.sectionTrash[0].rows.length, 2);
  assert.equal(restoreSection(book, book.sectionTrash[0]), true);
  const restored = exportArchive(again, zip);
  const active = unpack(restored).lib;
  assert.deepEqual(
    active.chapters.map((c) => c.id),
    original.chapters.map((c) => c.id),
  );
  assert.deepEqual(
    active.volumes.map((v) => v.id),
    original.volumes.map((v) => v.id),
  );
  assert.ok(active.chapters.every((c) => !c.deletedAt));
  assert.ok(active.volumes.every((v) => !v.deletedAt));
  const next = importArchive(restored, "three").data.books[0];
  const recovered = next.chapters.find((c) => c.body === "初雪又至。");
  assert.deepEqual(recovered.rich, rich("初雪又至。"));
  assert.deepEqual(recovered.formats, history);
  assert.equal(recovered.volume, "寒山");
  assert.deepEqual(unpack(source).lib, original);
});
test("单章回收经过 ZIP 往返仍可恢复，空卷与其他章节不消失", () => {
  const data = sample(),
    b = data.books[0];
  createVolume(b, "空卷");
  recycleSection(b, sectionAt(b, "chapter", 0));
  const zip = exportArchive(data);
  const next = importArchive(zip, "a").data;
  assert.equal(next.books[0].sectionTrash[0].kind, "chapter");
  restoreSection(next.books[0], next.books[0].sectionTrash[0]);
  const restored = importArchive(exportArchive(next, zip), "b").data.books[0];
  assert.equal(restored.chapters.length, 3);
  assert.ok(restored.volumeNames.includes("空卷"));
  assert.deepEqual(
    restored.chapters.find((c) => c.body === "初雪又至").history,
    ["初雪"],
  );
});
test("逐章队列、异常回收站位置、重复编号及损坏历史均有保护", () => {
  const data = sample(),
    b = data.books[0];
  b.chapters[0].step = { title: "章", volume: "卷", key: "" };
  assert.match(recycleSection(b, sectionAt(b, "volume", 0)), /逐章队列/);
  assert.equal(b.chapters.length, 3);
  b.chapters[0].step = null;
  recycleSection(b, sectionAt(b, "chapter", 0));
  for (const corrupt of [
    (b) => b.sectionTrash[0].positions.push(0),
    (b) => (b.sectionTrash[0].rows[0].at = -1),
    (b) => b.sectionTrash[0].rows[0].chapter.history.push(123),
    (b) => (b.chapters[0].agentKey = 1),
    (b) => (b.chapters[0].studyId = 1),
  ]) {
    const copy = structuredClone(data);
    corrupt(copy.books[0]);
    assert.throws(() => decode(JSON.stringify(copy)));
  }
});
test("单章回收后给分卷改名并复用旧卷名，恢复仍属于原卷，原卷 ID 不变", () => {
  const data = importArchive(exportArchive(sample()), "before").data;
  const b = data.books[0],
    old = singleBook(b).chapters[0];
  recycleSection(b, sectionAt(b, "chapter", 0));
  renameSection(b, sectionAt(b, "volume", 0), "寒山");
  createVolume(b, "第一卷");
  const next = decode(JSON.stringify(data)).books[0];
  restoreSection(next, next.sectionTrash[0]);
  assert.equal(next.chapters[next.index].volume, "寒山");
  assert.equal(singleBook(next).chapters[0].volumeId, old.volumeId);
});
test("从 ZIP 删除最后一章及所属卷后仍可重开，恢复后正文与历史保留且不会生成占位章节", () => {
  const data = initial(),
    b = data.books[0];
  b.chapters[0].body = "深夜";
  b.chapters[0].history = ["夜"];
  b.chapters[0].formats = [null];
  recycleSection(b, sectionAt(b, "volume", 0));
  const zip = exportArchive(data);
  const fresh = importArchive(zip, "a").data;
  const book = fresh.books[0];
  assert.equal(book.chapters.length, 0);
  assert.equal(book.sectionTrash[0].kind, "volume");
  assert.equal(unpack(zip).lib.books[0].lastChapterId, null);
  assert.equal(restoreSection(book, book.sectionTrash[0]), true);
  const again = importArchive(exportArchive(fresh, zip), "b").data.books[0];
  assert.equal(again.chapters.length, 1);
  assert.equal(again.chapters[0].body, "深夜");
  assert.deepEqual(again.chapters[0].history, ["夜"]);
});
