import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { rankingBoards } from "../src/core/rankingCatalog.ts";
import { positions } from "../src/core/charts.ts";
import {
  readRanks,
  writeRanks,
  rankFile,
} from "../src/exchange/rankArchive.ts";
const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", revision + ":src/" + file + ".ts"],
    { encoding: "utf8" },
  );
const raw = src("storage/local-rank-store");
const slice = (a, b) =>
  raw.slice(raw.indexOf(a), raw.indexOf(b, raw.indexOf(a)));
const db = new Map();
const code =
  src("config/rank-sources").slice(
    src("config/rank-sources").indexOf("const RANK_SITES"),
  ) +
  "\n" +
  slice("const snapKey", "const readValue") +
  slice("export const listSourceSnapshotDates", "const pruneSnapshots") +
  slice("export const toSourceOption", "export const enabledSources") +
  slice("const toSnapshotMeta", "export const getLocalRankLatestAll");
const legacy = runInNewContext(
  stripTypeScriptTypes(code.replaceAll("export const ", "const ")) +
    "\n({RANK_SOURCES,toSourceOption,getLocalRankLatest,snapKey})",
  {
    withStore: (_, run) => run({ getAllKeys: () => [...db.keys()] }),
    readValue: (key) => db.get(key),
    markLocalRankSourceViewed: () => {},
  },
);
assert.equal(legacy.RANK_SOURCES.length, rankingBoards.length);
for (const origin of legacy.RANK_SOURCES) {
  const old = legacy.toSourceOption(origin),
    b = rankingBoards.find((b) => b.id === old.id);
  assert.equal(b.platform, origin.siteCode);
  assert.equal(b.rankType, old.rankType);
  assert.equal(b.girl, old.gender === "female");
  if (b.platform === "fanqie") {
    assert.equal(b.category, old.categoryName);
    assert.equal(old.url.split("/").at(-1), b.code);
  }
  for (const [index, statDate] of ["2026-01-01", "2026-01-05"].entries()) {
    const items = (index ? [2, 3, 1] : [1, 2, 3]).map((n, i) => ({
      bookId: String(n),
      bookTitle: "小说" + n,
      bookUrl: "",
      rankNo: i + 1,
      rankChange: 0,
      metricText: "3万",
      metricValue: 30000 + n * index,
      categoryName: old.categoryName,
      readingCount: 0,
      coverUrl: "local-test",
    }));
    db.set(legacy.snapKey(old.id, statDate), {
      sourceId: old.id,
      statDate,
      fetchedAt: Date.parse(statDate),
      items,
    });
  }
}
const records = [...db].map(([key, value]) => ({ key, value }));
const bundle = readRanks({
  [rankFile]: new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-rank",
      store: "kv",
      keyPath: null,
      records,
    }),
  ),
});
assert.equal(bundle.count, 168);
const files = {};
writeRanks(files, bundle);
const store = JSON.parse(new TextDecoder().decode(files[rankFile]));
for (const { key, value } of store.records)
  assert.deepEqual(value, db.get(key));
db.clear();
for (const { key, value } of store.records) db.set(key, value);
for (const { id } of rankingBoards) {
  const [latest, prior] = bundle.histories.get(id);
  const { data } = await legacy.getLocalRankLatest({ sourceId: id });
  assert.equal(latest.day, data.snapshot.statDate);
  for (const [i, r] of positions(latest.rows, prior.rows).entries()) {
    const item = data.list[i];
    assert.equal(r.id, item.bookId);
    assert.equal(r.rank, item.rankNo);
    assert.equal(r.change, item.rankChangeDelta);
    assert.equal(r.heatChange, item.metricDelta);
  }
}
console.log(
  "PASS",
  revision,
  "84 sources, 168 snapshots, 504 books compared by previous rank and metric delta, lossless original readback",
);
