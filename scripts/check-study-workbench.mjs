import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import {
  matching,
  studyRows,
  upcoming,
  batchCaption,
  projectProgress,
  filters,
} from "../src/core/studyWork.ts";

const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const read = (path) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + path], {
    encoding: "utf8",
  });
const state = read("storage/local-breakdown.ts");
const view = read("views/BookBreakdown/Workbench.vue");
function block(s, first, last) {
  const i = s.indexOf(first),
    j = s.indexOf(last, i);
  assert.ok(i >= 0 && j > i);
  return s.slice(i, j).replaceAll("export const", "const");
}
const source = [
  block(state, "export const recalcLocalBreakdownProject", "/** 孤儿修复"),
  block(
    state,
    "export const pickLocalBreakdownChapters",
    "export const estimateLocalBreakdown",
  ),
  block(view, "const progressText =", "const filterStatus"),
  block(view, "const filterOptions:", "const activeInsightId"),
  block(view, "const filteredChapters =", "const currentParagraphs ="),
  block(view, "const statusLabelMap:", "const statusIconMap:"),
  block(view, "const formatWords =", "const canRequest ="),
  ";({filteredChapters,statusLabelMap,recalcLocalBreakdownProject,pickLocalBreakdownChapters,progressText,filterOptions,batchSummaryText,batchActionLabel})",
].join("\n");
const projectDetail = {},
  chapterList = {},
  filterStatus = {},
  batchEstimate = {};
const api = runInNewContext(stripTypeScriptTypes(source), {
  projectDetail,
  chapterList,
  filterStatus,
  batchEstimate,
  computed: (get) => ({
    get value() {
      return get();
    },
  }),
  nowIso: () => "",
});
assert.deepEqual(
  Array.from(api.filterOptions, (f) => f.label),
  filters,
);
let checked = 0;
for (let n = 0; n <= 7; n++) {
  for (let mask = 0; mask < 4 ** n; mask++) {
    const chapters = Array.from({ length: n }, (_, i) => ({
      sortNo: i + 1,
      id: i + 1,
      status: ["done", "wait", "failed", "processing"][
        Math.floor(mask / 4 ** i) % 4
      ],
      wordCount: [0, 9999, 10000, 10149, 1, 10203, 502][i],
    }));
    const project = { chapters, characterNames: [] };
    projectDetail.value = api.recalcLocalBreakdownProject(project);
    chapterList.value = chapters;
    const source = chapters.map((c) => ({
      body: "章节",
      studyWork:
        c.status === "processing" || c.status === "failed"
          ? {
              key: String(c.id),
              state: c.status === "processing" ? "pending" : "invalid",
            }
          : undefined,
    }));
    const plan = {
      items: source.map((chapter, i) => ({
        chapter,
        key: String(i + 1),
        analysis: chapters[i].status === "done" ? {} : undefined,
      })),
    };
    const live = source.filter((_, i) => chapters[i].status === "processing");
    const rows = studyRows(source, plan, live);
    for (const [i, row] of rows.entries()) {
      assert.equal(row.state, api.statusLabelMap[chapters[i].status]);
      row.words = chapters[i].wordCount;
    }
    for (const filter of api.filterOptions) {
      filterStatus.value = filter.value;
      assert.deepEqual(
        matching(rows, filter.label, "").map((r) => r.number),
        Array.from(api.filteredChapters.value, (c) => c.id),
      );
    }
    assert.equal(projectProgress(rows, !!live.length), api.progressText.value);
    const picked = api.pickLocalBreakdownChapters(project, { count: 5 });
    batchEstimate.value = {
      chapterCount: picked.length,
      words: picked.reduce((s, c) => s + c.wordCount, 0),
    };
    const next = upcoming(rows);
    assert.deepEqual(
      next.map((r) => r.number),
      Array.from(picked, (c) => c.id),
    );
    assert.deepEqual(batchCaption(next), {
      label: api.batchActionLabel.value,
      summary: api.batchSummaryText.value,
    });
    checked++;
  }
}
console.log(
  "PASS",
  rev,
  checked,
  "project states, progress text, next five chapters, word estimate and action label, live status and filter membership",
);
