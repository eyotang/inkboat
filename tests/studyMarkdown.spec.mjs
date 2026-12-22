import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter } from "../src/core/library.ts";
import {
  reportFilename,
  workbenchMarkdown,
} from "../src/core/studyMarkdown.ts";
import { studyPlan } from "../src/core/report.ts";
import { studyHash } from "../src/exchange/breakdown.ts";

const plan = (b) => studyPlan(b, studyHash);
function sample() {
  const b = book(1);
  b.name = "白露渡";
  b.chapters = [
    { ...chapter(1), title: "渡口", body: "𠀀字\n秘密", studyId: 1 },
    chapter(2),
    { ...chapter(3), title: "未读", body: "封存" },
  ];
  const row = plan(b).items[0];
  b.runs = [
    {
      task: "拆解",
      study: row.key,
      studyId: 1,
      output: JSON.stringify({
        summary: "归航",
        outline: [
          {
            title: "转折",
            startPara: 1,
            endPara: 2,
            text: "船靠岸",
            tags: [{ text: "线索" }, { text: "转折" }],
          },
        ],
        golden: { anchors: [{ quote: "私有引用", comment: "线索" }] },
      }),
    },
  ];
  b.runs.unshift({
    task: "全书报告",
    study: plan(b).structuredKey,
    output: JSON.stringify({
      editorNotes: "阶段观察",
      reusableTechniques: ["延迟揭晓"],
    }),
  });
  return b;
}
test("已完成卡片和有效的阶段汇总按工作台格式输出，空章计入总数，不泄露原文", () => {
  const b = sample();
  assert.equal(
    workbenchMarkdown(b, plan(b)),
    [
      "# 《白露渡》拆书报告",
      "",
      "- 总字数：6",
      "- 章节数：3",
      "- 已拆解：1 章",
      "",
      "## 全书汇总",
      "",
      "### 编辑手记",
      "",
      "阶段观察",
      "",
      "### 可复用技巧",
      "",
      "1. 延迟揭晓",
      "",
      "## 第1章 渡口",
      "",
      "**细纲**：归航",
      "",
      "**关键节点**：",
      "",
      "- 转折（1-2段）：船靠岸【线索、转折】",
      "",
    ].join("\n"),
  );
  b.chapters[0].studyWork = { state: "invalid", key: plan(b).items[0].key };
  assert.equal(workbenchMarkdown(b, plan(b)), "");
  delete b.chapters[0].studyWork;
  b.chapters[0].body += "改稿";
  assert.equal(workbenchMarkdown(b, plan(b)), "");
});
test("按本地年月日建议文件名，保留后缀且不切断生僻字", () => {
  const date = new Date(2026, 0, 2, 0, 0);
  assert.equal(
    reportFilename("白露/渡:口", date),
    "白露_渡_口-拆书报告-20260102.md",
  );
  const long = reportFilename(".𠀀".repeat(200), date);
  assert.ok(
    Buffer.byteLength(long) <= 255 &&
      long.isWellFormed() &&
      !long.startsWith("."),
  );
  assert.ok(long.endsWith("-拆书报告-20260102.md"));
});
