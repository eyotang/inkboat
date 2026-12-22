import test from "node:test";
import assert from "node:assert/strict";
import { chapter, initial, decode } from "../src/core/library.ts";
import {
  blankLedger,
  ledgerIndex,
  ledgerView,
} from "../src/core/storyLedger.ts";
import { createTask } from "../src/core/workflowTask.ts";
import { chapterPrompt } from "../src/core/workflowPlanning.ts";
import { workflowCheckContext } from "../src/core/workflowQuality.ts";
import {
  isolatedWorkflowSnapshot,
  workflowStoryLink,
} from "../src/core/workflowStory.ts";
import { digest } from "../src/exchange/archive.ts";

const hash = (s) => digest(new TextEncoder().encode(s));
const fact = "前哨传回离港暗号";
function fixture() {
  const data = initial();
  const book = data.books[0];
  book.chapters = [1, 2, 3, 4].map((no) => ({
    ...chapter(no),
    workflowId: "slot-" + no,
    body: "第" + no + "日。灯火照亮渡口。船已启程。",
  }));
  const [prior, indexed, target, later] = book.chapters;
  const task = (book.workflow = {
    ...createTask("示例模型", 4),
    status: "running",
    currentChapterId: indexed.workflowId,
  });
  const row = ledgerIndex(book, hash)[1];
  const proposal = (indexed.proposedPage = {
    stamp: row.stamp,
    model: task.model,
    editedAt: 17,
    text: {
      ...blankLedger(),
      summary: fact,
      people: "小舟｜掌灯人",
      quote: "第2日。\n灯火照亮渡口。",
      opens: "掌灯人之谜",
    },
  });
  return { data, book, prior, indexed, target, later, proposal, task };
}
function linked() {
  const f = fixture();
  const link = workflowStoryLink(f.book, f.indexed, hash);
  assert.match(link, /^[a-f0-9]{64}$/);
  f.task.storyLinks = [link];
  return f;
}
const visible = (book, before) =>
  isolatedWorkflowSnapshot(book, hash, before).chapters[1].storyPage?.text
    .summary;

test("连写期间只在正文及核对输入临时带出有引文的前章状态，不更改作者侧栏", () => {
  const { data, book, indexed, target, proposal, task } = linked();
  task.currentChapterId = target.workflowId;
  task.model = "换用下一章模型";
  const before = JSON.stringify(data);
  const view = isolatedWorkflowSnapshot(book, hash, target);
  assert.notEqual(view, book);
  assert.equal(view.chapters[2], target);
  assert.ok(chapterPrompt(view, target, { hash }).includes(fact));
  const state = workflowCheckContext(view, target, hash).state;
  assert.ok(state.includes(fact) && state.includes("掌灯人之谜"));
  assert.equal(visible(book, indexed), undefined);
  assert.equal(workflowCheckContext(book, target, hash).state, "");
  assert.ok(!chapterPrompt(book, target, { hash }).includes(fact));
  assert.equal(ledgerView(book, ledgerIndex(book, hash), 4).entries.length, 0);
  view.chapters[1].storyPage.text.summary = "只修改视图";
  assert.equal(proposal.text.summary, fact);
  assert.equal(JSON.stringify(data), before);
  assert.throws(() => isolatedWorkflowSnapshot(book, hash, chapter(3)));
});

test("恢复后同一连写任务可用，其他书、单章改稿、停驻任务或未登记候选均不引用", () => {
  const { data } = linked();
  const restored = decode(JSON.stringify(data)).books[0];
  assert.equal(visible(restored), fact);
  const excluded = [
    (b) => (b.localBookId += 1),
    (b) => (b.workflow.id = "another-task"),
    (b) => (b.workflow.single = true),
    (b) => (b.chapters[1].workflowId = "another-chapter"),
    (b) => (b.chapters[1].workflowIncomplete = true),
    (b) => delete b.workflow.storyLinks,
    (b) => delete b.workflow,
    ...[
      "paused",
      "interrupted",
      "failed",
      "review_required",
      "canceled",
      "succeeded",
    ].map((s) => (b) => (b.workflow.status = s)),
  ];
  for (const update of excluded) {
    const b = structuredClone(restored);
    update(b);
    assert.equal(visible(b), undefined, String(update));
  }
  restored.workflow.storyLinks = ["无效记录"];
  assert.throws(() => decode(JSON.stringify({ ...data, books: [restored] })));
});

test("仅绑定本任务刚整理的章，拒绝无引文、不实引文、错误模型及已失效的章节", () => {
  for (const update of [
    (f) => (f.proposal.text.quote = ""),
    (f) => (f.proposal.text.quote += "\n非本章原文"),
    (f) => (f.proposal.model = "其他来源"),
    (f) => delete f.proposal.model,
    (f) => (f.task.currentChapterId = f.prior.workflowId),
    (f) => (f.prior.edited = 99),
    (f) => (f.indexed.body += "改稿"),
    (f) => (f.task.single = true),
  ]) {
    const f = fixture();
    update(f);
    assert.equal(
      workflowStoryLink(f.book, f.indexed, hash),
      undefined,
      String(update),
    );
  }
});

test("作者修改前文或候选、拒绝、手工更正及采用后，失效记录不会覆盖作者决定", () => {
  for (const update of [
    (f) => (f.prior.body += "改稿"),
    (f) => (f.prior.title = "新章名"),
    (f) => (f.indexed.volume = "其他卷"),
    (f) => (f.proposal.text.summary = "另一条候选"),
    (f) => (f.proposal.editedAt += 1),
    (f) => delete f.indexed.proposedPage,
    (f) => (f.indexed.storyCorrection = { text: "已离开", editedAt: 25 }),
    (f) => (f.prior.storyCorrection = { text: "前文有误", editedAt: 25 }),
    (f) => (f.book.storyOpening = { text: "更正开篇", editedAt: 25 }),
    (f) => {
      f.indexed.memoryKey = "key";
      f.book.memories = [
        { scope: "book", content: "原记录有误", afterChapterKey: "key" },
      ];
    },
  ]) {
    const f = linked();
    update(f);
    assert.equal(visible(f.book), undefined, String(update));
  }
  const { book, indexed, target, later, proposal } = linked();
  later.storyCorrection = { text: "后文更正", editedAt: 25 };
  later.body = "修改后文";
  assert.equal(visible(book, target), fact);
  indexed.storyPage = {
    ...proposal,
    text: { ...blankLedger(), summary: "作者已核验" },
  };
  assert.equal(visible(book, target), "作者已核验");
  assert.equal(workflowStoryLink(book, indexed, hash), undefined);
});
