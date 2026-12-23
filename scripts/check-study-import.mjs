import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { studyImportSummary } from "../src/core/studyImport.ts";

const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = execFileSync(
  "git",
  ["-C", referenceRoot, "show", rev + ":src/views/BookBreakdown/index.vue"],
  { encoding: "utf8" },
);
const section = (a, b) =>
  source.slice(
    source.indexOf("const " + a + " ="),
    source.indexOf("const " + b + " ="),
  );
const ref = runInNewContext(
  stripTypeScriptTypes(
    section("stats", "currentFileLabel") +
      section("projectProgressLabel", "startProcess") +
      "\n; (item)=>{mapResult(item);const {title,author,tags,progress}=analysisResult.value;return {title,author,tags,progress,stage:resultStageLabel(),description:resultDescription(),stats:stats().map(x=>[x.label,x.value])}}",
  ),
  { computed: (f) => f, analysisResult: { value: {} } },
);
for (const [status, state] of [
  ["wait", "待拆解"],
  ["failed", "失败"],
  ["done", "已完成"],
]) {
  let checks = 0;
  for (const n of [1, 9999, 10000, 10500, 16789])
    for (const project of [
      { names: [], tags: [] },
      {
        author: "甲",
        names: ["甲", "乙"],
        mood: "热血",
        tags: ["群像", "玄幻"],
      },
    ]) {
      const expected = ref({
        ...project,
        status,
        title: "江上",
        wordCount: n,
        characterCount: project.names.length,
        chapterCount: 2,
      });
      const value = studyImportSummary(
        {
          name: "江上",
          studyProject: project,
          chapters: [{ body: "江".repeat(n - 1) }, { body: " 𠀀\n" }],
        },
        state,
      );
      assert.deepEqual(value, JSON.parse(JSON.stringify(expected)));
      checks++;
    }
  console.log("PASS", rev, status, checks, "summary cases");
}
