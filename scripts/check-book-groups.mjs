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
import { catalogue, sortOptions } from "../src/core/catalog.ts";
import { book, initial } from "../src/core/library.ts";
const file = "views/MyBooks/index.vue";
const source =
  reviewed(
    file,
    335,
    342,
    "13e9b2391131487f9f8d096f7ff9709ea00270ec8c8ac48ff6d34b1a8fa0c7d4",
  ) +
  reviewed(
    file,
    568,
    574,
    "ad35ee80c1967ba9f65809b4146159e7e3ad2bc7c28434c8403e8c2946b6a30e",
  ) +
  reviewed(
    file,
    583,
    604,
    "e940bc2270b9ae3384a0118bfc72abce8fd7c621fcb1b2ad97dffe155cd27ae1",
  );
const activeSortOption = {};
const ref = runInNewContext(
  stripTypeScriptTypes(source) + "\n;({sortOptions,matchKeyword,compareBooks})",
  { activeSortOption, wordCounter: { value: (b) => b.wordCount } },
);
assert.deepEqual(
  Array.from(ref.sortOptions, (o) => o.label),
  [...sortOptions],
);
const lib = initial();
lib.groupNames = ["连载中", "待写", "完结"];
const rows = Array.from({ length: 15 }, (_, i) => ({
  id: i + 1,
  title: ["雾港", "北海", "雾港", "来信"][i % 4],
  category: i % 2 ? "悬疑" : "科幻",
  intro: i % 3 ? "风起" : "潮落",
  tags: i % 5 ? ["北岛", "Mystery"] : [],
  group: ["", "连载中", "完结"][i % 3],
  updateTime: 100 + (i % 4),
  createTime: 1 + (i % 5),
  wordCount: i % 6,
}));
lib.books = rows.map((r) => ({
  ...book(r.id),
  localBookId: r.id,
  name: r.title,
  notes: "设定",
  groupOverride: r.group,
  profile: { ...r, created: r.createTime, updated: r.updateTime },
}));
for (const sort of ref.sortOptions) {
  activeSortOption.value = sort;
  let n = 0;
  for (const keyword of [
    "",
    "mystery",
    "北岛 mystery",
    "悬疑",
    "风起",
    "港 科",
    "设定",
    "连载中",
    "#1",
    "来信",
  ]) {
    const found = rows
      .filter((b) => ref.matchKeyword(b, keyword))
      .sort(ref.compareBooks);
    for (const group of [null, "", ...lib.groupNames]) {
      const list = catalogue(
        lib,
        keyword,
        group,
        sort.label,
        (b) => b.name + " #" + b.localBookId,
        (b) => b.profile.wordCount,
      );
      assert.equal(list.total, found.length);
      for (const section of list.groups) {
        const hits = found.filter((r) => r.group === section.name);
        assert.equal(section.count, hits.length);
        assert.deepEqual(
          section.rows.map((r) => r.book.localBookId),
          group === null || group === section.name ? hits.map((r) => r.id) : [],
        );
      }
      n++;
    }
  }
  console.log("PASS", sort.label, n, "cases");
}
