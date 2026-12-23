import { open, expect, test } from "nsh/test";
import { book, chapter, initial, type Library } from "../../src/core/library";
import { createTask } from "../../src/core/workflowTask";

function fixture(goal = 2) {
  const data = initial(),
    b = data.books[0];
  b.name = "旧港";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "雾港",
    targetWords: "1800",
    chapterTargetWords: "60",
    volumes: [{ title: "第一卷", summary: "旧港风云", chapterCount: goal }],
  };
  b.chapters = [1, 2].map((n) => ({
    ...chapter(n),
    workflowId: "ch" + n,
    prosePlan: { summary: "渡口", detail: "到港", expanded: true },
  }));
  b.chapters[0].body = "旧港。";
  b.chapters[0].workflowIncomplete = false;
  const copy = book(2);
  copy.name = "旧港";
  copy.localBookId = 2;
  copy.chapters[0].workflowId = "ch2";
  data.books.push(copy);
  data.lastBookId = 2;
  return data;
}
async function launch(data: Library) {
  const a = await open("../WorkflowLocksHarness.tsx", {
    platform: "macos",
    width: 860,
    height: 620,
    network: {},
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  return a;
}

test("队列预留待写章，收起、切章和切同名书不转移正文锁，暂停后可键入，迟到响应不解锁新流", async () => {
  const a = await launch(fixture());
  await a.press("开始");
  await a.waitFor("即时 queued 目录锁 正文开 动作锁");
  await a.waitFor("正文#1");
  await a.waitFor("首书正文 开 锁");
  await a.waitFor("当前 running 目录锁 正文开 动作锁");
  await a.press("普通");
  await a.waitFor("当前 running 目录锁 正文开 动作开");
  await a.press("末章");
  await a.waitFor("当前 running 目录锁 正文锁 动作锁");
  await a.press("切书");
  await a.waitFor("当前 新书 目录开 正文开 动作开");
  expect(a.shows("首书正文 开 锁")).toBe(true);
  await a.press("切书");
  await a.press("工作流");
  await a.press("暂停");
  await a.waitFor("当前 paused 目录开 正文开 动作锁");
  await a.press("普通");
  await a.waitFor("当前 paused 目录开 正文开 动作开");
  await a.press("继续");
  await a.waitFor("即时 queued 目录锁 正文锁 动作锁");
  await a.waitFor("正文#2");
  await a.press("放行");
  await a.wait(90);
  expect(a.shows("当前 running 目录锁 正文锁 动作锁")).toBe(true);
  await a.press("停止");
  await a.waitFor("当前 canceled 目录开 正文开 动作开");
  await a.press("放行");
  await a.wait(90);
  expect(a.shows("首书正文 开 开")).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("待确认放开正文，接受后故事整理和动态分卷规划不沿用旧章锁，下一章从细纲开始受保护", async () => {
  const a = await launch(fixture(3));
  await a.press("末章");
  await a.press("开始");
  await a.waitFor("正文#1");
  await a.press("放行");
  await a.waitFor("当前 review_required 目录锁 正文开 动作开");
  await a.press("通过");
  await a.waitFor("整理#2");
  await a.waitFor("当前 running 目录锁 正文开 动作锁");
  await a.press("放行");
  await a.waitFor("规划#3");
  expect(a.shows("首书正文 开 开")).toBe(true);
  await a.press("放行");
  await a.waitFor("细纲#4");
  await a.waitFor("首书正文 开 开 锁");
  await a.press("末章");
  await a.waitFor("当前 running 目录锁 正文锁 动作锁");
  await a.press("停止");
  await a.waitFor("当前 canceled 目录开 正文开 动作开");
  expect(a.requests().length).toBe(0);
});

test("继续时暂无目标，首次落盘后已有正文可改。只有空书的虚拟首章继续受目录保护", async () => {
  const data = fixture(3);
  const b = data.books[0];
  b.chapters[1].body = "另一章";
  b.chapters[1].workflowIncomplete = false;
  b.workflow = {
    ...createTask("local", 1),
    status: "paused",
    currentChapterId: "ch2",
    chapterNo: 2,
  };
  const a = await launch(data);
  await a.press("末章");
  await a.waitFor("当前 paused 目录开 正文开 动作开");
  await a.press("继续");
  await a.waitFor("即时 queued 目录锁 正文锁 动作锁");
  await a.waitFor("规划#1");
  await a.waitFor("当前 running 目录锁 正文开 动作锁");
  await a.press("停止");
  const empty = fixture(1);
  empty.books[0].chapters = [];
  const e = await launch(empty);
  await e.press("普通");
  await e.press("开始");
  await e.waitFor("规划#1");
  await e.waitFor("当前 running 目录锁 正文锁 动作锁");
  await e.press("停止");
  await e.waitFor("当前 canceled 目录开 正文开 动作开");
});

test("冷启动只读投影中断或待确认，不主动续跑，单章换剧情不会因旧章已完成而漏锁", async () => {
  const data = fixture();
  const b = data.books[0];
  b.index = 1;
  b.chapters[1].workflowIncomplete = true;
  b.chapters[1].body = "断点";
  b.workflow = {
    ...createTask("local", 1),
    status: "running",
    currentChapterId: "ch2",
    chapterNo: 2,
  };
  const a = await launch(data);
  await a.waitFor("当前 interrupted 目录开 正文开 动作锁");
  await a.press("首章");
  await a.waitFor("当前 interrupted 目录开 正文开 动作开");
  expect(a.shows("静止")).toBe(true);
  b.workflow.review = { summary: "请核对", issues: [] };
  const review = await launch(data);
  await review.waitFor("当前 review_required 目录锁 正文开 动作开");
  expect(review.shows("静止")).toBe(true);
  const rewrite = await launch(fixture());
  await rewrite.press("单章换剧情");
  await rewrite.waitFor("即时 queued 目录锁 正文锁 动作锁");
  await rewrite.waitFor("剧情#1");
  await rewrite.waitFor("首书正文 锁 开");
  await rewrite.press("放行");
  await rewrite.waitFor("当前 review_required 目录锁 正文开 动作开");
  expect(rewrite.requests().length).toBe(0);
});
