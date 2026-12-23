import { referenceUrl } from "./reference-root.mjs";
// Compare the reviewed reference functions with the NSH calculations over the same local snapshots.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { analyzeSources, rankDates } from "../src/core/rankAnalysis.ts";
function reviewed(file, start, end, hash) {
  const raw = readFileSync(
    new URL(
      "src/storage/local-rank-" + file + ".ts",
      referenceUrl,
    ),
    "utf8",
  );
  const part = raw.slice(
    raw.indexOf(start),
    raw.indexOf(end, raw.indexOf(start)),
  );
  assert.equal(createHash("sha256").update(part).digest("hex"), hash);
  return part.replaceAll("export const ", "const ");
}
const analysis = reviewed(
  "analysis",
  "export const getLocalRankCategoryDistribution",
  "export const getLocalRankAuthorTrend",
  "1c69d44d1c18e039a943d589f0e5a17df73fe5c37ada38db44b15717951117da",
);
const compare = reviewed(
  "store",
  "export const attachCompare",
  "\n// categoryCode →",
  "a3dcbb7e5130c430347cda8a8de2c335ea573bf602987d89b9a3e36a53d833d2",
);
const today = "2026-01-05";
const buckets = Array.from({ length: 11 }, (_, i) => ({
  code: String(i),
  category: "分类" + i,
  invalid: false,
  history: rankDates(today, 32)
    .reverse()
    .flatMap((day, j) => {
      if (j === 3 || (i + j) % 7 === 1) return [];
      const rows = Array.from({ length: 1 + ((i * 3 + j) % 9) }, (_, k) => {
        const id = String(k === (i + j) % 3 ? 1000 : 10 * i + ((k + j) % 10));
        return {
          id,
          title: "书" + id,
          author: "作者",
          value: "20",
          rankChange: (k % 3) - 1,
          category: "子类" + i,
          primary: "分类" + i,
        };
      });
      return [{ day, rows }];
    }),
}));
function readSnapshot(i, date) {
  const snapshot = buckets[i].history.find((s) => s.day === date);
  if (!snapshot) return null;
  return {
    statDate: date,
    items: snapshot.rows.map((row, k) => ({
      bookId: row.id,
      bookTitle: row.title,
      rankNo: k + 1,
      rankChange: row.rankChange,
      categoryName: row.primary,
      categorySubName: row.category,
    })),
  };
}
const original = runInNewContext(
  stripTypeScriptTypes(compare + "\n" + analysis) +
    "\n({getLocalRankCategoryDistribution,getLocalRankTagTrends,getLocalRankChange,getLocalRankCompetitor})",
  {
    localDate: () => today,
    enabledSources: () => buckets.map((b, legacyId) => ({ ...b, legacyId })),
    toSourceOption: (s) => s,
    readSnapshot,
    readNewestSnapshot: (i) => readSnapshot(i, buckets[i].history[0].day),
    listSourceSnapshotDates: (i) => buckets[i].history.map((s) => s.day),
  },
);
function same(actual, expected) {
  assert.deepEqual(actual, JSON.parse(JSON.stringify(expected)));
}
for (const statDate of [today, "2025-12-31", "2026-01-02", ""]) {
  const model = analyzeSources(buckets, today, statDate, "0");
  const dist = (
    await original.getLocalRankCategoryDistribution({ statDate })
  ).data.list.slice(0, 10);
  same(
    model.distribution.map((x) => [x.name, x.count]),
    dist.map((x) => [x.categoryName, x.count]),
  );
  const changes = (await original.getLocalRankChange({ sourceId: 0, statDate }))
    .data;
  same(
    model.change.map((r) => [r.id, r.rank, r.change]),
    changes.list.map((r) => [r.bookId, r.rankNo, r.rankChange]),
  );
  assert.equal(model.prior ?? null, changes.compareDate);
  for (const days of [7, 15, 30]) {
    const tags = (await original.getLocalRankTagTrends({ days })).data;
    same(
      model.tags(days).lines,
      tags.list.map((t) => ({
        name: t.tag,
        values: t.series.map((s) => s.count),
        total: t.series.reduce((sum, s) => sum + s.count, 0),
      })),
    );
    same(
      model.tags(days).dates,
      tags.list[0].series.map((s) => s.date),
    );
    const bookIds = "1000,2,44,79,99";
    const books = (
      await original.getLocalRankCompetitor({
        days,
        bookIds,
        endDate: statDate,
      })
    ).data.list;
    const result = model.compare(
      days,
      bookIds.split(",").map((id) => ({ id, title: id })),
    );
    same(
      result.dates,
      books[0].series.map((s) => s.date),
    );
    same(
      result.lines,
      books.map((b) => ({
        name: b.bookTitle,
        values: b.series.map((s) => s.rankNo),
      })),
    );
    console.log(
      "PASS",
      statDate || "newest",
      days,
      "days: categories, tags, changes, competitors",
    );
  }
}
