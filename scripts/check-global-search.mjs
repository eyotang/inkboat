import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { movePaletteCursor, paletteResults } from "../src/core/palette.ts";
const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = execFileSync(
  "git",
  [
    "-C",
    referenceRoot,
    "show",
    revision + ":src/components/GlobalSearchPalette.vue",
  ],
  { encoding: "utf8" },
);
function part(start, end) {
  const a = src.indexOf(start),
    b = src.indexOf(end, a);
  assert(a >= 0 && b > a);
  return src.slice(a, b);
}
const code =
  part("const FEATURE_ENTRIES", "const router =") +
  part("const normalizedQuery", "watch(normalizedQuery") +
  part("const moveActive", "const handleInputKeydown");
const books = { value: [] },
  query = { value: "" },
  activeIndex = { value: 0 };
const ref = runInNewContext(
  stripTypeScriptTypes(code) + "\n({FEATURE_ENTRIES,flatItems,moveActive})",
  {
    books,
    query,
    activeIndex,
    appConfigStore: { isFeatureEnabled: () => true },
    computed: (get) => ({
      get value() {
        return get();
      },
    }),
  },
);
const queries = new Set([
  "",
  " ",
  "未知功能",
  "码字统计",
  "作品",
  "归",
  " 设置 ",
  "备份",
  "Agent",
  "mxGl",
  "榜单风向 rank",
  "WTFK",
  "Café",
  "🔥",
  "工作流历史",
]);
for (const { title, keywords } of ref.FEATURE_ENTRIES) {
  for (const part of [title, ...title, ...keywords.split(" ")]) {
    queries.add(part);
    queries.add(" " + part.toUpperCase() + " ");
  }
}
let runs = 0,
  moves = 0;
for (const count of [0, 1, 20, 21, 49]) {
  books.value = Array.from({ length: count }, (_, i) => ({
    id: 101 + i,
    title: i === 0 ? "码字统计" : i === 1 ? "Café🔥" : "归途" + i,
    wordCount: i * 100,
  }));
  const input = books.value.map((b) => ({ localBookId: b.id, name: b.title }));
  for (const q of queries) {
    query.value = q;
    const actual = paletteResults(input, q, false);
    const expected = Array.from(ref.flatItems.value, (item) => [
      item.bookId ?? 0,
      item.label,
    ]);
    assert.deepEqual(
      actual.map((item) => [item.id, item.title]),
      expected,
      q,
    );
    activeIndex.value = 0;
    let current = 0;
    for (const delta of [-1, 1, 1, -1]) {
      ref.moveActive(delta);
      current = movePaletteCursor(current, delta, actual.length);
      assert.equal(current, activeIndex.value);
      moves++;
    }
    runs++;
  }
}
console.log(
  "PASS",
  revision,
  ref.FEATURE_ENTRIES.length,
  "desktop features,",
  queries.size,
  "queries,",
  runs,
  "ordered results,",
  moves,
  "reference cursor transitions",
);
