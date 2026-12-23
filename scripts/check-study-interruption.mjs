import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { book, chapter } from "../src/core/library.ts";
import { studyPlan } from "../src/core/report.ts";
import { studyRows, upcoming } from "../src/core/studyWork.ts";
import { projectRows, studyHash } from "../src/exchange/studyArchive.ts";

const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = execFileSync(
  "git",
  [
    "-C",
    referenceRoot,
    "show",
    revision + ":src/storage/local-breakdown.ts",
  ],
  { encoding: "utf8" },
);
const extract = (start, end) =>
  source
    .slice(source.indexOf(start), source.indexOf(end))
    .replaceAll("export const", "const");
const reference = runInNewContext(
  stripTypeScriptTypes(
    extract("export const recalcLocalBreakdownProject", "const toSummary =") +
      extract(
        "export const pickLocalBreakdownChapters",
        "export const estimateLocalBreakdown",
      ) +
      "\n;({recalcLocalBreakdownProject,repairOrphanProject,pickLocalBreakdownChapters})",
  ),
  {
    nowIso: () => "",
    isLiveLocalTask: () => false,
    writeLocalBreakdownProject: async () => {},
  },
);

const states = [
  "wait",
  "done",
  "failed",
  "processing",
  "failed+card",
  "processing+card",
];
const b = book(1);
b.chapters = Array.from({ length: 4 }, (_, i) => ({
  ...chapter(i + 1),
  body: "江水" + i,
  studyId: i + 1,
}));
const keys = studyPlan(b, studyHash).items.map((row) => row.key);
const total = states.length ** keys.length;
for (let n = 0; n < total; n++) {
  b.runs = [];
  const chapters = b.chapters.map((c, i) => {
    const state = states[Math.floor(n / states.length ** i) % states.length];
    const status = state.split("+")[0];
    delete c.studyWork;
    if (status === "failed" || status === "processing")
      c.studyWork = {
        key: keys[i],
        state: status === "failed" ? "invalid" : "pending",
      };
    if (state === "done" || state.endsWith("+card"))
      b.runs.push({
        task: "拆解",
        studyId: i + 1,
        study: keys[i],
        output: JSON.stringify({ summary: "来信" + i }),
      });
    return { id: i + 1, sortNo: i + 1, status };
  });
  const expected = reference.recalcLocalBreakdownProject({
    id: 1,
    chapters,
    characterNames: [],
  });
  await reference.repairOrphanProject(expected);
  const actual = projectRows(b)[0].value;
  const plan = studyPlan(b, studyHash);
  assert.equal(actual.status, expected.status);
  assert.equal(actual.progress, expected.progress);
  assert.deepEqual(
    actual.chapters.map((c) => c.status),
    chapters.map((c) => c.status),
  );
  assert.deepEqual(
    plan.covered,
    chapters.filter((c) => c.status === "done").map((c) => c.id),
  );
  assert.deepEqual(
    upcoming(studyRows(b.chapters, plan)).map((r) => r.number),
    Array.from(
      reference.pickLocalBreakdownChapters(expected, { count: 5 }),
      (c) => c.id,
    ),
  );
}
console.log(
  "PASS",
  revision,
  total,
  "cold starts, chapter/project status, progress, report coverage and retry order",
);
