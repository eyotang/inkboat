import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial } from "../src/core/library.ts";
import {
  rankFile,
  readRanks,
  writeRanks,
} from "../src/exchange/rankArchive.ts";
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
const doc = (id, day = "2026-02-01", title = "秋水") => ({
  key: "snap:" + id + ":" + day,
  value: {
    sourceId: id,
    statDate: day,
    fetchedAt: 1767561600000,
    items: [
      {
        bookTitle: title,
        bookId: "81",
        authorName: "白云",
        rankNo: 7,
        metricValue: 27000,
        metricText: "2.7万",
        categoryName: "都市",
        categorySubName: "日常",
        coverUrl: "original",
      },
    ],
  },
});
function fixture(...records) {
  const p = unpack(exportArchive(initial()));
  p.files[rankFile] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-rank",
      store: "kv",
      keyPath: null,
      records,
    }),
  );
  return pack(p);
}
test("三站整库 ZIP 经桌面 SQLite 往返保留作者、二级分类、封面与榜单偏好", async () => {
  const bytes = fixture(doc(1), doc(23), doc(25), {
    key: "settings",
    value: { mode: "manual", viewedSourceIds: [25, 23, 1] },
  });
  const { tables, assets } = prepareDatabase(bytes),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    const ranks = importArchive(copy.bytes, "桌面").ranks;
    assert.deepEqual(ranks, importArchive(bytes, "原始").ranks);
    const row = ranks.histories.get(25)[0].rows[0];
    assert.deepEqual(
      [row.primary, row.category, row.metricText, row.value],
      ["都市", "日常", "2.7万", "27000"],
    );
  } finally {
    db.close();
  }
});
test("跨批合并保留首包同日榜单，不改外部作品号", () => {
  const bytes = combineArchives([
    fixture(doc(1)),
    fixture(doc(1, undefined, "冲突"), doc(23)),
  ]);
  const ranks = importArchive(bytes, "合并").ranks;
  assert.equal(ranks.count, 2);
  assert.equal(ranks.histories.get(1)[0].rows[0].title, "秋水");
  assert.equal(ranks.histories.get(23)[0].rows[0].id, "81");
});
test("无效日期、编号错配和未知来源不投影，原记录仍可导出", () => {
  const files = unpack(
    fixture(
      doc(1, "2026-02-30"),
      doc(999),
      { ...doc(1), key: "snap:2:2026-02-01" },
      doc(23),
    ),
  ).files;
  const ranks = readRanks(files);
  assert.equal(ranks.skipped, 3);
  assert.equal(ranks.count, 1);
  writeRanks(files, ranks);
  assert.equal(readRanks(files).skipped, 3);
});
test("恢复不裁剪 121 份，支持本机样本新增、旧样本替换与清理", () => {
  const files = unpack(
    fixture(
      ...Array.from({ length: 121 }, (_, i) =>
        doc(1, new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10)),
      ),
    ),
  ).files;
  const ranks = readRanks(files);
  assert.equal(ranks.count, 121);
  assert.equal(ranks.histories.get(1).at(-1).day, "2025-01-01");
  ranks.histories.get(1)[0].rows[0].title = "秋水新编";
  ranks.histories.set(25, [
    {
      day: "2026-01-01",
      rows: [
        {
          id: "13",
          title: "月下",
          author: "燕归",
          category: "悬疑",
          value: "7万",
        },
      ],
    },
  ]);
  writeRanks(files, ranks);
  const next = readRanks(files);
  assert.equal(next.histories.get(1)[0].rows[0].title, "秋水新编");
  assert.equal(next.histories.get(25)[0].easyRank.items[0].metricValue, 70000);
  ranks.histories.clear();
  writeRanks(files, ranks);
  assert.equal(readRanks(files).count, 0);
});
