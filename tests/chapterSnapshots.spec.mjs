import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode, chapter } from "../src/core/library.ts";
import { parseBookJson } from "../src/exchange/bookTransfer.ts";
import {
  pendingSnapshotIds,
  assignSnapshotIds,
  chapterBatch,
} from "../src/exchange/chapterSnapshots.ts";
import { previewFolder, recoveredBook } from "../src/exchange/folderRestore.ts";
const time = new Date(2026, 0, 9, 6, 5, 4).getTime();
const tag = (lib) => assignSnapshotIds(lib, pendingSnapshotIds(lib));
test("未使用的书架占位不生成文件，空白作品与新增章分配独立编号", () => {
  const lib = initial();
  lib.starterId = 1;
  assert.equal(pendingSnapshotIds(lib).length, 0);
  lib.books[0].name = "书";
  tag(lib);
  const first = lib.books[0].chapters[0];
  lib.books[0].chapters.push({ ...first });
  tag(lib);
  const b = decode(JSON.stringify(lib)).books[0];
  assert.notEqual(b.chapters[0].snapshotId, b.chapters[1].snapshotId);
  assert.equal(first.snapshotId, b.chapters[0].snapshotId);
  const { batch } = chapterBatch(b, time);
  assert.equal(batch.stamp, "20260109-060504");
  assert.equal(batch.reference, undefined);
  assert.equal(batch.chapters[0].textContent, "");
});
test("卷序、卷内章序、改名、移卷和重读以持久章节编号合并", () => {
  const lib = initial(),
    b = lib.books[0];
  b.name = "江南";
  b.volumeNames = ["序", "卷一", "卷二"];
  b.chapters = [chapter(1), chapter(2), chapter(3)];
  b.chapters.forEach((c, i) => {
    c.volume = i === 2 ? "卷二" : "卷一";
    c.body = String(i + 1);
  });
  tag(lib);
  const first = chapterBatch(b, time).batch;
  assert.deepEqual(
    first.chapters.map((c) => [c.volumeOrderNo, c.orderNo]),
    [
      [2, 1],
      [2, 2],
      [3, 1],
    ],
  );
  const latest = decode(JSON.stringify(lib)).books[0];
  latest.chapters.push(latest.chapters.shift());
  latest.chapters[2].title = "终章";
  latest.chapters[2].volume = "卷二";
  const second = chapterBatch(latest, time + 60000).batch;
  const files = [second, first].flatMap((r) =>
    r.chapters.map(({ volumeTitle, ...c }) => ({
      path:
        r.bookTitle +
        "_" +
        r.bookId +
        "/" +
        volumeTitle +
        "_" +
        c.volumeId +
        "/" +
        c.title +
        "_" +
        c.chapterId +
        "/" +
        r.stamp +
        "-v1.json",
      content: JSON.stringify({ ...c, backupAt: r.at }),
    })),
  );
  const restored = recoveredBook(
    previewFolder({ warnings: [], directory: "砚舟备份", files }).books[0],
  );
  assert.deepEqual(
    restored.chapters.map((c) => c.body),
    ["2", "3", "1"],
  );
  assert.equal(restored.chapters[2].title, "终章");
  assert.equal(restored.chapters[2].volume, "卷二");
});
test("迁移资料指向备份章，富文本随章，旧编号和原资料保持不变", () => {
  const lib = initial(),
    doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "月" }] }],
    };
  const b = parseBookJson(
    JSON.stringify({
      version: 1,
      book: { id: 51, title: "江" },
      volumes: [{ id: 2, title: "卷" }],
      chapters: [
        {
          id: 3,
          volumeId: 2,
          title: "章",
          textContent: "月",
          contentJson: doc,
        },
      ],
      reference: {
        characters: [{ id: 4, bookId: "51", name: "夜" }],
        worldSettings: [
          { id: 6, bookId: "51", name: "大海", relatedChapterIds: ["3"] },
        ],
        timelineEvents: [
          { id: 8, bookId: "51", title: "遇险", chapterId: "3", timeOrder: 10 },
        ],
        storylines: [
          { id: 9, bookId: "51", name: "回归", firstChapterId: "3" },
        ],
      },
    }),
  ).book;
  b.localBookId = 37;
  lib.books = [b];
  tag(lib);
  const before = JSON.stringify(b);
  const { batch, failed } = chapterBatch(b, time);
  assert.equal(failed, 0);
  assert.equal(JSON.stringify(b), before);
  assert.equal(batch.reference.characters[0].bookId, "37");
  const id = String(b.chapters[0].snapshotId);
  assert.equal(batch.reference.timelineEvents[0].chapterId, id);
  assert.equal(batch.reference.storylines[0].firstChapterId, id);
  assert.deepEqual(batch.reference.worldSettings[0].relatedChapterIds, [id]);
  assert.deepEqual(batch.chapters[0].contentJson, doc);
  b.chapters[0].body = "改";
  assert.equal(chapterBatch(b, time).batch.chapters[0].contentJson, null);
});
