import { referenceUrl } from "./reference-root.mjs";
// Compare bytes against the exact reviewed 2.1.3 exporter. No network or live library.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { positions, rankCsv } from "../src/core/charts.ts";
const source = readFileSync(
  new URL(
    "src/storage/local-rank-analysis.ts",
    referenceUrl,
  ),
  "utf8",
);
const exporter = source.slice(source.indexOf("const csvEscape ="));
assert.equal(
  createHash("sha256").update(exporter).digest("hex"),
  "917e959dab615b19633b0acac54244b7a473bd596ae2c39ae7a094cdfdc2eaa2",
);
const code = stripTypeScriptTypes(
  exporter.replace(
    "export const exportLocalRankCsv",
    "const exportLocalRankCsv",
  ),
);
const book = {
  id: "a",
  title: '风,雨与"海"',
  category: "玄幻",
  author: "舟",
  value: "3万",
  chapter: "终章\n归港",
  status: "连载中",
  rankChange: 3,
};
const sample = Array.from({ length: 1008 }, (_, i) => ({
  ...book,
  id: String(i),
  title: i === 5 ? book.title : "书" + i,
}));
for (const [label, rows, all] of [
  ["single", positions(sample.slice(0, 8), [sample[5]]).slice(5), false],
  ["aggregate", positions(sample, [sample[5]]).slice(5), true],
  [
    "old-cache",
    positions(
      [{ ...book, chapter: "", status: "", rankChange: undefined }],
      [],
    ),
    false,
  ],
]) {
  const list = rows.map((r) => ({
    rankNo: r.rank,
    bookTitle: r.title,
    authorName: r.author,
    categoryName: r.category,
    statusText: r.status,
    metricText: r.value,
    rankChangeDelta: all ? null : r.change,
    rankChange: r.rankChange,
    lastChapterTitle: r.chapter,
  }));
  const page = ({ page, size }) => ({
    data: { list: list.slice((page - 1) * size, page * size) },
  });
  const original = runInNewContext(code + "\nexportLocalRankCsv", {
    Blob,
    getLocalRankLatest: page,
    getLocalRankLatestAll: page,
  });
  const blob = await original(all ? { siteCode: "fanqie" } : { sourceId: 1 });
  const bytes = Buffer.from(rankCsv(rows, all));
  assert.deepEqual(bytes, Buffer.from(await blob.arrayBuffer()));
  console.log(
    "PASS",
    label,
    bytes.length,
    "bytes",
    createHash("sha256").update(bytes).digest("hex"),
  );
}
