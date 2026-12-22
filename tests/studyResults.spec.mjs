import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter } from "../src/core/library.ts";
import { readBreakdown } from "../src/core/readBreakdown.ts";
import { studyHash } from "../src/exchange/breakdown.ts";
import { paceArchive } from "../src/exchange/paceArchive.ts";
import {
  verifyPaceCard,
  newStudyProject,
} from "../src/core/studyCheckpoint.ts";
import {
  resultDetails,
  readDetails,
  reportLines,
} from "../src/core/studyResults.ts";
const card = {
  oneLine: "返程",
  events: Array.from({ length: 7 }, () => ({ summary: "🌙".repeat(62) })),
  hooks: [{ text: "船笛".repeat(32) }],
  payoffs: [{ type: "揭秘" }, { quote: "返航", type: "意外" }],
  threads: [
    { action: "plant", text: "旧票" },
    { action: "other", text: "无关" },
    { action: "payoff", text: "铜铃" },
  ],
  facts: ["未展示信息"],
};
test("本地卡与备份卡按 Unicode 码点截取事件、钩子、爽点和伏笔", () => {
  const expected = {
    events: Array(6).fill("🌙".repeat(60)),
    hooks: ["船笛".repeat(20)],
    payoffs: ["揭秘", "返航"],
    planted: ["旧票"],
    paid: ["铜铃"],
  };
  assert.deepEqual(resultDetails(card), expected);
  assert.deepEqual(readDetails({ document: JSON.stringify(card) }), expected);
  assert.equal(readDetails({ document: "{" }), undefined);
  assert.deepEqual(reportLines({ a: ["回家", null, 2], b: { c: "码头" } }), [
    "回家",
    "码头",
  ]);
});
test("旧备份导入后对话按目录读有效索引，排除正文、内部字段与过期卡", () => {
  const b = book(1);
  b.localBookId = 8;
  b.studySource = true;
  b.studyProject = { ...newStudyProject(), id: -1 };
  const c = chapter(1);
  c.body = "正文不能从报告泄露";
  c.studyChapterId = -2;
  b.chapters = [c];
  paceArchive({
    "idb/agent-canon.json": new TextEncoder().encode(
      JSON.stringify({
        db: "ew-agent-canon",
        store: "records",
        records: [
          {
            key: "card:breakdown:-1:-2",
            value: { chapterId: "-2", status: "active", card },
          },
        ],
      }),
    ),
  }).study([b]);
  verifyPaceCard(c.agentPace);
  assert.equal(c.agentPace.document, undefined);
  assert.throws(() =>
    verifyPaceCard({
      ...c.agentPace,
      details: { ...c.agentPace.details, paid: [12] },
    }),
  );
  const read = (chapterNo) =>
    JSON.parse(
      readBreakdown(
        [b],
        b,
        { projectId: "8", ...(chapterNo ? { chapterNo } : {}) },
        studyHash,
      ),
    );
  assert.equal(read().chapters[0].indexed, true);
  assert.equal(read().progress, 0);
  assert.deepEqual(read(1).indexCard, {
    oneLine: "返程",
    ...resultDetails(card),
  });
  assert.doesNotMatch(JSON.stringify(read(1)), /不能|未展示/);
  c.body += "变化";
  assert.equal(read().chapters[0].indexed, undefined);
  assert.equal(read(1).indexCard, undefined);
});
