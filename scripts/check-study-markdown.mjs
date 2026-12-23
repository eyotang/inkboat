import { referenceRoot } from "./reference-root.mjs";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chapter, book } from "../src/core/library.ts";
import { studyHash } from "../src/exchange/breakdown.ts";
import { studyPlan } from "../src/core/report.ts";
import {
  workbenchMarkdown,
  reportFilename,
} from "../src/core/studyMarkdown.ts";

const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (file) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", revision + ":src/" + file],
    { encoding: "utf8" },
  );
const storage = source("storage/local-breakdown.ts"),
  view = source("views/BookBreakdown/Workbench.vue");
const body = storage
  .slice(storage.indexOf("export const exportLocalBreakdownMarkdown"))
  .replace("export const", "const");
const naming = view.slice(
  view.indexOf("const safeFilename"),
  view.indexOf("const handleExport"),
);
const filename = view.match(
  /const filename = (`\$\{safeFilename\(bookTitle.value\)\}.*?\.md`)/,
)[1];
const stamp = new Date(2026, 0, 2, 9, 35);
const b = book(1);
b.name = "渡口:行舟/夜航";
const cards = Array.from({ length: 4 }, (_, i) => ({
  summary: "江上来信" + (i + 1),
  outline: [
    {
      title: "来信",
      text: "信中藏着航线。",
      range: i % 2 ? "1-1段" : "1-2段",
      tags: i % 2 ? [] : [{ text: "暗示" }, { text: "悬念" }],
    },
  ],
  rhythm:
    i === 0
      ? []
      : [{ label: "转折", value: i % 2 ? "强" : "", desc: "信上的字迹变了。" }],
  setting: [{ name: "北岸", type: i % 2 ? "" : "地点", desc: "旧渡口" }],
  relations: [{ from: "江叔", to: "阿青", relation: "师徒", desc: "分头寻人" }],
}));
b.chapters = cards.map((_, i) => ({
  ...chapter(i + 1),
  title: ["渡口", "出发", "追问", "回信"][i],
  body: "舟\n𠀀字",
  studyId: i + 1,
}));
const plan = () => studyPlan(b, studyHash);
let cases = 0;
for (let mask = 1; mask < 16; mask++)
  for (const summary of [false, true]) {
    b.runs = [];
    const included = (i) => Boolean(mask & (1 << i));
    for (const item of plan().items)
      if (included(item.number - 1))
        b.runs.push({
          task: "拆解",
          study: item.key,
          studyId: item.number,
          output: JSON.stringify(cards[item.number - 1]),
        });
    const numbers = plan().covered;
    const first = numbers[0],
      last = numbers.at(-1);
    const report = summary
      ? {
          editorNotes: "用旧信串联。",
          outlineRecovery: [
            {
              stage: "起",
              goal: "寻找失踪者",
              chapters: "开篇",
              payoff: "发现新线索",
            },
            { stage: "承", goal: "追查笔迹" },
          ],
          characterArcs: [
            { name: "阿青", arc: "从迷惘到坚定", keyChapters: numbers },
          ],
          foreshadowLedger: [
            {
              item: "水印",
              plantChapter: first,
              payoffChapter: last,
              status: "recovered",
            },
            { item: "空信封", plantChapter: last, status: "pending" },
          ],
          reusableTechniques: ["首尾呼应", "视角切换"],
        }
      : null;
    if (report)
      b.runs.unshift({
        task: "全书报告",
        study: plan().structuredKey,
        output: JSON.stringify(report),
      });
    const project = {
      title: b.name,
      wordCount: 12,
      chapterCount: 4,
      report,
      chapters: b.chapters
        .map((c, i) => ({
          id: i,
          title: c.title,
          sortNo: i + 1,
          status: included(i) ? "done" : "wait",
        }))
        .reverse(),
    };
    const ref = runInNewContext(
      stripTypeScriptTypes(
        naming +
          "\n" +
          body +
          "\n;({exportLocalBreakdownMarkdown,name:" +
          filename.replace("new Date()", "stamp") +
          "})",
      ),
      {
        Blob,
        stamp,
        bookTitle: { value: b.name },
        readLocalBreakdownProject: async () => project,
        readLocalBreakdownContent: async (id) => ({ analysis: cards[id] }),
      },
    );
    assert.equal(reportFilename(b.name, stamp), ref.name);
    const expected = await ref.exportLocalBreakdownMarkdown({ projectId: 1 });
    const actual = workbenchMarkdown(b, plan());
    assert.deepEqual(
      Buffer.from(actual),
      Buffer.from(await expected.arrayBuffer()),
    );
    if (mask === 15 && summary && process.argv[2])
      writeFileSync(process.argv[2], actual);
    cases++;
  }
console.log(
  "PASS",
  revision,
  cases,
  "workbench UTF-8 reports and filenames, all non-empty subsets of 4 chapters with and without book review",
);
