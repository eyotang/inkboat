import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { workbenchChapterJob, readStudyAnswer } from "../src/core/breakdown.ts";

const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (path) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + path], {
    encoding: "utf8",
  });
import { studyReply } from "../src/core/studyAnswer.ts";
import { insightAt } from "../src/core/studyReader.ts";
import { addStudyAnswer } from "../src/core/breakdown.ts";
import { newStudyProject } from "../src/core/studyCheckpoint.ts";
import { book, chapter } from "../src/core/library.ts";
import { studyHash } from "../src/exchange/breakdown.ts";
const engine = source("utils/local-breakdown-engine.ts");
const lib = source("utils/ai-json.ts");
const reference = runInNewContext(
  stripTypeScriptTypes(
    (
      lib +
      "\n" +
      engine.slice(
        engine.indexOf("export const normalizeChapterAnalysis"),
        engine.indexOf("export interface BreakdownAnalysisResult"),
      )
    ).replaceAll("export const ", "const ") +
      "\n;({normalizeChapterAnalysis,parseAiJson,mergeCharacterNames})",
  ),
  { asText: (v) => String(v ?? "").trim() },
);
const object = (value) => JSON.parse(JSON.stringify(value));
const c = { ...chapter(1), body: "渡口\n风起\n雨落\n回声\n登船" };
const b = book(1);
b.chapters = [c];
b.studySource = true;
b.studyProject = newStudyProject();
const job = workbenchChapterJob(b, c, studyHash);
const raw = {
  summary: " 登船 ",
  outline: [
    {},
    {
      title: " 旧信 ",
      text: "说明",
      tags: [{ text: "开篇" }, { text: "悬念", tone: "hot" }, {}],
    },
  ],
  setting: [{ tags: [" 江 ", ""] }, {}],
  rhythm: [{ value: 2, desc: "转折" }],
  relations: [
    { from: "沈青", to: "江叔" },
    { from: "沈青", to: "顾晚" },
    { desc: "旧识" },
  ],
  golden: { anchors: [{ quote: "风起" }, {}] },
};
const project = { characterNames: [] };
let count = 0;
const values = [null, undefined, 0, 1, -9, 2.6, "4.4", 5, 6, 9999, "错误"];
for (const startPara of values)
  for (const endPara of values) {
    Object.assign(raw.outline[1], { startPara, endPara });
    const ref = reference.normalizeChapterAnalysis(raw, 5);
    const actual = JSON.parse(readStudyAnswer(b, job, JSON.stringify(raw)));
    const comparable = object(ref.analysis);
    for (const item of comparable.outline)
      for (const tag of item.tags) tag.tone ??= "";
    assert.deepEqual(
      {
        ...actual,
        outline: actual.outline.map(({ startPara, endPara, ...node }) => ({
          ...node,
          range: startPara + "-" + endPara + "段",
        })),
      },
      comparable,
    );
    assert.deepEqual(
      Array.from(
        { length: 5 },
        (_, i) => insightAt(actual.outline, i + 1)?.id ?? null,
      ),
      object(ref.insightIds),
    );
    count++;
  }
reference.mergeCharacterNames(
  project,
  reference.normalizeChapterAnalysis(raw, 5).analysis,
);
addStudyAnswer(
  b,
  job,
  { task: "拆解", time: 1 },
  readStudyAnswer(b, job, JSON.stringify(raw)),
);
assert.deepEqual(b.studyProject.names, object(project.characterNames));
console.log(
  "PASS",
  rev,
  count,
  "range pairs, outline, dimensions, anchors, tags, ownership and project names",
);
const inputs = [
  JSON.stringify(raw),
  '<think>草稿</think>{"summary":"上岸"}',
  '说明 {"outline":[{"title":"来信"}]}。',
  '{"summary":"水路","outline":[{"title":"舟',
  '{"summary":"落款","outline":[{"title":"船"},',
  '{"summary":"海","outline":[{"title":"雨"}], "tail":',
  '{"summary":"上岸","outline":[{"title":"灯"}], invalid',
  '{"summary":"行舟\\',
  '{"summary":"内嵌 \\" 引号"}',
  '```json\n{"summary":"信件"}\n```',
];
for (const input of inputs)
  assert.deepEqual(
    studyReply(input, true),
    object(reference.parseAiJson(input, ["summary", "outline"])),
  );
console.log(
  "PASS",
  inputs.length,
  "model reply envelopes and truncated responses",
);
const cap = Number(
  engine.match(/const CHAPTER_MAX_PROMPT_PARAGRAPHS = (\d+)/)[1],
);
for (const n of [cap - 1, cap, cap + 1, cap * 2]) {
  c.body = Array.from({ length: n }, (_, i) => "段" + (i + 1)).join("\n");
  const req = workbenchChapterJob(b, c, studyHash);
  assert.equal(req.messages.user.match(/^\[\d+\] /gm).length, Math.min(n, cap));
}
console.log("PASS 4 request lengths around", cap, "paragraphs");
