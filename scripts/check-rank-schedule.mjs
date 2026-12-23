import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { record, dayKey, recentSample } from "../src/core/rankHistory.ts";
import { rankHomeFilter, sameRankHome } from "../src/core/rankHome.ts";
import { rankingBoards } from "../src/core/rankingCatalog.ts";
const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", revision + ":src/" + file],
    { encoding: "utf8" },
  );
const store = src("storage/local-rank-store.ts"),
  sources = src("config/rank-sources.ts"),
  view = src("views/NovelRank/index.vue");
let now = Date.parse("2026-05-01T12:00:00");
class Clock extends Date {
  static now() {
    return now;
  }
}
const db = new Map(),
  calls = [];
const ctx = {
  Date: Clock,
  window: { dispatchEvent() {} },
  CustomEvent: class {},
  throwIfAborted() {},
  dispatchStorageEvent() {},
  RANK_AUTO_CRAWLED_EVENT: "auto",
  setTimeout: (fn) => fn(),
  withRecordStore: (dbName, storeName, keyPath, mode, run) =>
    run({
      get: (k) => db.get(k),
      put: (v, k) => db.set(k, v),
      delete: (k) => db.delete(k),
      getAllKeys: () => [...db.keys()],
    }),
  crawlRankSource: async (s) => {
    calls.push(s.legacyId);
    return { items: [{ bookTitle: "样本" }] };
  },
};
const wrap = (code) =>
  stripTypeScriptTypes(
    code
      .replaceAll("export const ", "const ")
      .replaceAll("export type ", "type ")
      .replaceAll("export interface ", "interface "),
  );
const legacy = runInNewContext(
  wrap(
    sources.slice(sources.indexOf("const RANK_SITES")) +
      "\n" +
      store.slice(
        store.indexOf("const DB_NAME"),
        store.indexOf("export const enabledSources"),
      ),
  ) +
    "\n({localDate,crawlAndSave,markLocalRankSourceViewed,maybeAutoCrawlLocalRank,toSourceOption,RANK_SOURCES})",
  ctx,
);
const rows = [
  { id: "7", title: "样本", author: "甲", category: "历史", value: "1" },
];
let cases = 0;
for (const stamp of [
  "2026-05-01T12:00:00",
  "2024-06-28T00:05:00",
  "2026-11-06T23:55:00",
  "2025-01-02T00:03:00",
]) {
  now = Date.parse(stamp);
  for (const age of [-5, 0, 1799999, 1800000, 1800001, 7200000]) {
    for (const manual of [true, false]) {
      db.clear();
      const history = [0, 1, 7, 119, 120, 121, 370].map((offset) => ({
        day: legacy.localDate(offset),
        fetchedAt: now - (offset ? offset * 86400000 : age),
        rows,
      }));
      for (const s of history) db.set("snap:1:" + s.day, s);
      const result = await legacy.crawlAndSave(1, { manual });
      const reuse = recentSample(history[0], now, manual);
      assert.equal(reuse, !result.crawled);
      const list = reuse
        ? history
        : record(history, { day: dayKey(new Date(now)), fetchedAt: now, rows })
            .samples;
      assert.deepEqual(
        list.map((s) => s.day).sort(),
        [...db.keys()].map((k) => k.split(":")[2]).sort(),
      );
      cases++;
    }
  }
}
db.clear();
calls.length = 0;
db.set("settings", { mode: "auto", viewedSourceIds: [] });
for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 11])
  await legacy.markLocalRankSourceViewed(id);
assert.equal(
  db.get("settings").viewedSourceIds.join(","),
  "11,13,12,10,9,8,7,6,5,4,3,2",
);
await legacy.maybeAutoCrawlLocalRank();
await legacy.maybeAutoCrawlLocalRank();
assert.deepEqual(calls, [11, 13, 12, 10, 9, 8]);
const body = view.slice(
  view.indexOf("const buildCurrentHomeFilter ="),
  view.indexOf("const currentHomeFilter ="),
);
const ref = (value) => ({ value });
const state = {
  selectedPlatform: ref(""),
  selectedSourceId: ref(0),
  currentAllSource: ref(null),
  currentSelectedSource: ref(null),
  rankType: ref(""),
  gender: ref(""),
  useDerivedCategories: ref(false),
  selectedCategoryCode: ref(""),
  selectedDerivedCategoryName: ref(null),
  selectedCategoryName: ref(null),
};
const pref = runInNewContext(
  wrap(body) + "\n({buildCurrentHomeFilter,sameHomePreference})",
  state,
);
for (const source of legacy.RANK_SOURCES) {
  const o = legacy.toSourceOption(source),
    b = rankingBoards.find((b) => b.id === o.id);
  const fan = b.platform === "fanqie";
  state.selectedPlatform.value = b.platform;
  state.selectedSourceId.value = fan ? o.id : 0;
  state.currentAllSource.value = fan ? null : o;
  state.currentSelectedSource.value = fan ? o : null;
  state.useDerivedCategories.value = !fan;
  state.selectedCategoryName.value = o.categoryName;
  state.rankType.value = o.rankType;
  state.gender.value = o.gender ?? "male";
  const original = pref.buildCurrentHomeFilter(),
    ours = rankHomeFilter(b.code, b.chart ?? 1, b.girl, "");
  assert.deepEqual(ours, JSON.parse(JSON.stringify(original)));
  for (const key of [
    "siteCode",
    "rankType",
    "gender",
    "categoryCode",
    "sourceId",
    "categoryName",
  ]) {
    const other = { ...original, [key]: "changed" };
    assert.equal(
      sameRankHome(other, ours),
      pref.sameHomePreference(other, original),
    );
  }
}
console.log(
  "PASS",
  revision,
  Intl.DateTimeFormat().resolvedOptions().timeZone,
  cases,
  "crawl and cutoff cases, 12 visits, 6 auto targets, 84 home filters and 504 comparisons",
);
