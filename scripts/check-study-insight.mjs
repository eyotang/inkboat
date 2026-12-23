import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { workbenchChapterJob, readStudyAnswer } from "../src/core/breakdown.ts";
import { resolvePrompt } from "../src/core/prompts/resolve.ts";

const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (path) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + path], {
    encoding: "utf8",
  });
const prompts = source("config/breakdown-prompts.ts");
const engine = source("utils/local-breakdown-engine.ts");
import { insightAt, insightStart } from "../src/core/studyReader.ts";
const build = stripTypeScriptTypes(
  prompts
    .slice(
      prompts.indexOf("const materialBlock"),
      prompts.indexOf("/** 全书汇总报告"),
    )
    .replace("export const", "const") + "\n;buildChapterBreakdownMessages",
);
const normalize = runInNewContext(
  stripTypeScriptTypes(
    engine
      .slice(
        engine.indexOf("export const normalizeChapterAnalysis"),
        engine.indexOf("const mergeCharacterNames"),
      )
      .replace("export const", "const") + "\n;normalizeChapterAnalysis",
  ),
  { asText: (v) => String(v ?? "").trim() },
);
const paragraphs = ["江水", "来信", "旧案", "船灯", "渡口", "离岸"];
const chapters = Array.from({ length: 4 }, (_, i) => ({
  title: "渡口" + (i + 1),
  body: paragraphs.join("\n"),
}));
const book = { name: " 白露渡 ", chapters };
const hash = (raw) => raw;
for (const edits of [
  {},
  {
    "breakdown.chapterTask": { text: "拆解开场" },
    "breakdown.system": {
      text: "{{JSON形状}} {{补充要求}}",
      temperature: 0.41,
    },
  },
  { "breakdown.chapterShape": { text: "以文字描述的自定义结构" } },
]) {
  const read = (...args) => resolvePrompt(edits, ...args).text;
  const reference = runInNewContext(build, {
    promptText: read,
    renderPromptText: read,
  });
  for (const chapterNo of [1, 3, 4]) {
    const c = chapters[chapterNo - 1];
    const expected = reference({
      bookTitle: book.name,
      chapterTitle: c.title,
      chapterNo,
      paragraphs,
      isGolden: chapterNo <= 3,
    });
    const job = workbenchChapterJob(book, c, hash, edits);
    for (const { role, content } of expected)
      assert.equal(job.messages[role], content);
    assert.equal(
      job.temperature,
      resolvePrompt(edits, "breakdown", "system").temperature,
    );
    console.log(
      "PASS",
      rev,
      "chapter",
      chapterNo,
      "system + user",
      Object.keys(edits).join(" ") || "default",
    );
  }
}
const ranges = [];
for (let startPara = 1; startPara <= 6; startPara++)
  for (let endPara = startPara; endPara <= 6; endPara++)
    ranges.push({
      startPara,
      endPara,
      title: "节点",
      text: "情节",
      tags: [{ text: "钩子", tone: "hot" }],
    });
const job = workbenchChapterJob(book, chapters[0], hash);
let count = 0;
for (const first of ranges)
  for (const second of ranges)
    for (const third of ranges) {
      const raw = { summary: "细纲", outline: [first, second, third] };
      const ref = normalize(raw, 6);
      const card = JSON.parse(readStudyAnswer(book, job, JSON.stringify(raw)));
      for (let i = 0; i < 6; i++)
        assert.equal(
          insightAt(card.outline, i + 1)?.id ?? null,
          ref.insightIds[i],
        );
      for (const node of card.outline) {
        const index = ref.insightIds.indexOf(node.id);
        assert.equal(
          insightStart(card.outline, node.id),
          index < 0 ? undefined : index + 1,
        );
      }
      count++;
    }
console.log(
  "PASS",
  count,
  "ordered triples of paragraph ranges, ownership and first visible paragraph",
);
