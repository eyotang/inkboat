import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { workbenchReportJob } from "../src/core/breakdown.ts";
import { resolvePrompt } from "../src/core/prompts/resolve.ts";

const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (path) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + path], {
    encoding: "utf8",
  });
const prompts = source("config/breakdown-prompts.ts");
const engine = source("utils/local-breakdown-engine.ts");
const start = engine.indexOf(
  "const briefs: string[]",
  engine.indexOf("export const generateLocalBreakdownReport"),
);
assert.ok(start >= 0);
const extract = engine.slice(
  start,
  engine.indexOf("const raw = await requestLocalChatCompletion", start),
);
const build =
  prompts.slice(
    prompts.indexOf("const materialBlock"),
    prompts.indexOf("/** 单章拆解"),
  ) +
  prompts
    .slice(prompts.indexOf("export const buildBookReportMessages"))
    .replace("export const", "const");
const code = stripTypeScriptTypes(
  build +
    "\n; (async (doneChapters, bookTitle)=>{" +
    extract +
    "\nreturn buildBookReportMessages({bookTitle,chapterBriefs:briefs})})",
);
const items = [
  {
    number: 1,
    title: "启航",
    analysis: {
      summary: "渡口",
      rhythm: [{ label: "伏笔", value: "船票" }, { label: "冲突" }],
    },
  },
  { number: 2, title: "未拆" },
  { number: 3, title: "离岸", analysis: { summary: "告别", rhythm: [] } },
];
for (const edits of [
  {},
  {
    "breakdown.reportTask": { text: "概括节奏" },
    "breakdown.system": {
      text: "{{JSON形状}} {{补充要求}}",
      temperature: 0.36,
    },
  },
]) {
  const read = (...args) => resolvePrompt(edits, ...args).text;
  const reference = runInNewContext(code, {
    promptText: read,
    renderPromptText: read,
    asText: (v) => String(v ?? "").trim(),
    readLocalBreakdownContent: async (id) => items[id - 1],
  });
  for (const title of ["  白露渡  ", ""]) {
    const expected = await reference(
      items.map(({ number, title }) => ({ id: number, sortNo: number, title })),
      title,
    );
    const job = workbenchReportJob(
      title,
      { items, covered: [1, 3], structuredKey: "sample" },
      edits,
    );
    for (const { role, content } of expected)
      assert.equal(job.messages[role], content);
    assert.equal(
      job.temperature,
      resolvePrompt(edits, "breakdown", "system").temperature,
    );
    console.log(
      "PASS",
      rev,
      "chapters 1,3",
      title ? "title" : "empty title",
      Object.keys(edits).length ? "custom" : "default",
      "system + user",
    );
  }
}
