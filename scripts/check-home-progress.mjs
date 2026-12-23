import { referenceUrl } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
function reviewed(file, start, end, hash) {
  const source =
    readFileSync(
      new URL("src/" + file, referenceUrl),
      "utf8",
    )
      .split("\n")
      .slice(start - 1, end)
      .join("\n") + "\n";
  assert.equal(createHash("sha256").update(source).digest("hex"), hash);
  return source;
}
import dayjs from "../.tools/ew-ui-819f83e/node_modules/dayjs/dayjs.min.js";
import { recentBooks } from "../src/core/catalog.ts";
import { initial, book } from "../src/core/library.ts";
import {
  homeShare,
  homeProgress,
  grouped,
  wordLabel,
  editTime,
} from "../src/core/home.ts";
const source = reviewed(
  "views/Home/components/WritingProgressCard.vue",
  84,
  119,
  "362756fc5b0a8259e4904fda10404a4b6e8192de2337a91561fc1b0a98eb8a67",
);
const progress = {},
  overview = {};
const ref = runInNewContext(
  stripTypeScriptTypes(source) +
    "\n;({manualPercent,aiPercent,aiRatio,fetchProgress,formatNumber})",
  {
    computed: (f) => f,
    progress,
    getStatsOverview: () => overview,
    getStatsStreak: () => 0,
    progressLoading: {},
  },
);
let n = 0;
for (const manual of [null, 0, 1, 29, 1450, 2750, 13000])
  for (const ai of [null, 0, 10, 550, 1234])
    for (const goal of [0, 200, 2500, 4000, 50000]) {
      Object.assign(overview, {
        manualWords: manual,
        aiWords: ai,
        manualTargetWords: goal,
        aiTargetWords: goal,
      });
      ref.fetchProgress();
      const ratio = ref.aiRatio();
      assert.equal(homeShare(manual, ai), ratio === null ? "—" : ratio + "%");
      assert.deepEqual(homeProgress(manual, goal), {
        goal: progress.value.manualTarget,
        percent: ref.manualPercent(),
      });
      assert.deepEqual(homeProgress(ai, goal), {
        goal: progress.value.aiTarget,
        percent: ref.aiPercent(),
      });
      assert.equal(grouped(manual), ref.formatNumber(manual));
      n++;
    }
console.log("PASS", n, "manual and AI progress, ratio and number formatting");
const format = reviewed(
  "views/Home/home-format.ts",
  6,
  34,
  "337bd4c7e6cd68ed083c551405cefab48ce402750ba9ef7869773b5c312a0be3",
);
const now = new Date(2026, 2, 24, 10, 30).getTime();
const shelf = runInNewContext(
  stripTypeScriptTypes(format.replaceAll("export const", "const")) +
    "\n;({getSortedBooks,formatWordCount,formatUpdateTime})",
  { dayjs: (...args) => (args.length ? dayjs(...args) : dayjs(now)) },
);
for (const words of [undefined, null, -2, 0, 9999, 10000, 10500, 243999])
  assert.equal(wordLabel(words), shelf.formatWordCount(words));
for (const minutes of [
  -1, 0, 1, 59, 60, 1400, 1440, 20115, 43199, 43200, 51000,
]) {
  const stamp = now - minutes * 60000;
  assert.equal(
    editTime(stamp, now),
    shelf.formatUpdateTime(new Date(stamp).toISOString()),
  );
}
console.log(
  "PASS 8 word counts and 11 time boundaries",
  Intl.DateTimeFormat().resolvedOptions().timeZone,
);
for (const times of [
  [2, 2, 2],
  [1, 2, 3],
  [2, 3, 3],
  [3, 1, 2],
  [null, 2, 3],
]) {
  const rows = times.map((t, i) => ({ i, createTime: 4, updateTime: t }));
  const lib = initial();
  lib.index = 2;
  lib.books = rows.map((r) => ({
    ...book(r.i + 1),
    profile: { created: r.createTime, updated: r.updateTime },
  }));
  assert.deepEqual(
    recentBooks(lib).map((b) => b.index),
    shelf
      .getSortedBooks(rows)
      .slice(0, 2)
      .map((b) => b.i),
  );
}
console.log("PASS 5 shelf and resume orders");
