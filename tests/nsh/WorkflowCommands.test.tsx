import { open, test, expect } from "nsh/test";
import { initial, chapter, book, decode } from "../../src/core/library";
import { createTask } from "../../src/core/workflowTask";
function fixture(review = false) {
  const data = initial(),
    b = data.books[0];
  b.workflowModel = "local";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "旧港",
    targetWords: "1800",
    chapterTargetWords: "80",
    volumes: [{ title: "第一卷", summary: "出发", chapterCount: 2 }],
  };
  b.chapters = [1, 2].map((n) => ({
    ...chapter(n),
    body: n === 1 ? "旧港。" : "灯塔。",
    history: ["原稿" + n],
    workflowIncomplete: n === 1,
    workflowId: "ch" + n,
    prosePlan: { summary: "渡船", detail: "风雨", expanded: true },
  }));
  b.runs = [
    {
      task: "润色",
      model: "local",
      time: Date.now(),
      output: "新",
      inputTokens: 1,
      outputTokens: 1,
      applied: false,
    },
  ];
  if (review)
    b.workflow = {
      ...createTask("local", 1),
      status: "review_required",
      chapterNo: 1,
      totalChapters: 2,
      currentChapterId: "ch1",
      currentChapterTitle: b.chapters[0].title,
      review: { issues: ["核对"], summary: "旧港" },
    };
  const copy = book(2);
  copy.localBookId = 2;
  copy.chapters[0].workflowId = "ch1";
  data.books.push(copy);
  data.lastBookId = 2;
  return JSON.stringify(data);
}
async function start(review = false) {
  const a = await open("../WorkflowCommandHarness.tsx", {
    platform: "macos",
    width: 980,
    height: 680,
    storage: { "library.v1": fixture(review) },
    network: {},
  });
  await a.waitFor("已保存");
  return a;
}
test("流式生成前已打开的选区、候选与排版事务在提交时重查，不触发主稿或历史写入", async () => {
  const a = await start();
  await a.press("准备");
  await a.waitFor("可续写");
  await a.waitFor("可替换");
  await a.press("开始");
  await a.waitFor("挂起1");
  await a.waitFor("不可续写");
  await a.waitFor("不可替换");
  await a.press("迟到回调");
  await a.waitFor("写入0次");
  expect(a.shows("插入0")).toBe(true);
  await a.wait(350);
  const b = decode(a.storage()["library.v1"]).books[0];
  expect(b.chapters[0].body).toBe("旧港。");
  expect(b.chapters[0].history).toEqual(["原稿1"]);
  expect(b.chapters.length).toBe(2);
  expect(b.workflow?.checkpoint?.text.includes("渡船还未到")).toBe(true);
  expect(b.runs.every((r) => !r.applied)).toBe(true);
  await a.press("放行");
  await a.waitFor("review_required");
  await a.press("修改");
  await a.waitFor("作者手稿");
  await a.waitFor("回潮");
  expect(a.requests().length).toBe(0);
});
test("运行中的本书仍可恢复其他章历史，主动插入随编辑模式区分，另一本同编号书不被锁", async () => {
  const a = await start();
  await a.press("开始");
  await a.waitFor("挂起1");
  await a.press("切章");
  await a.waitFor("灯塔。");
  await a.press("切模式");
  await a.press("插入");
  expect(a.shows("插入0")).toBe(true);
  await a.press("恢复");
  await a.waitFor("原稿2");
  await a.press("切模式");
  await a.press("插入");
  await a.waitFor("插入1");
  await a.press("切书");
  await a.press("修改");
  await a.waitFor("作者手稿");
  await a.press("切书");
  await a.press("切章");
  await a.waitFor("旧港。");
  await a.press("修改");
  expect(a.shows("旧港。")).toBe(true);
  await a.press("暂停");
  await a.waitFor("paused");
  await a.press("修改");
  await a.waitFor("作者手稿");
  await a.press("放行");
  await a.wait(380);
  const data = decode(a.storage()["library.v1"]);
  expect(data.books[0].chapters.map((c) => c.body)).toEqual([
    "作者手稿",
    "原稿2",
  ]);
  expect(data.books[1].chapters[0].body).toBe("作者手稿");
  expect(a.requests().length).toBe(0);
});
test("确认阶段允许选区改写、恢复历史及标题编辑，目录保护独立生效", async () => {
  const a = await start(true);
  await a.press("准备");
  await a.waitFor("可替换");
  await a.press("选区");
  await a.waitFor("新港。");
  await a.press("恢复");
  await a.waitFor("旧港。");
  await a.press("修改");
  await a.waitFor("回潮");
  await a.waitFor("作者手稿");
  await a.wait(380);
  const b = decode(a.storage()["library.v1"]).books[0];
  expect(b.workflow?.status).toBe("review_required");
  expect(b.chapters[0].title).toBe("回潮");
  expect(b.runs.some((r) => r.task === "润色" && r.applied)).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("后台生成仍可查找，快捷润色、取词、补全、跨章替换在实际目标章受保护，暂停后恢复", async () => {
  const data = JSON.parse(fixture());
  data.books[0].chapters[1].body = "灯塔与旧港。";
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    clock: {},
    storage: { "library.v1": JSON.stringify(data) },
    network: {
      "POST http://127.0.0.1:11434/api/generate": () => ({
        body: { done: true, response: "旧港。" },
        delay: 35000,
      }),
    },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("自动生文");
  await app.press("开始生成");
  await app.waitFor("id:workflowDraftLocked");
  await app.wait(450);
  await app.press("普通编辑");
  await app.keyboard.press("mod+/");
  await app.keyboard.press("alt+/");
  await app.keyboard.press("mod+shift+/");
  expect(app.shows("id:modelDraft")).toBe(false);
  await app.keyboard.press("mod+shift+l");
  expect(app.shows("id:wordPickerSearch")).toBe(false);
  expect(app.enabled("id:completionStatus")).toBe(false);
  await app.press("id:chapter-1");
  expect(app.enabled("id:completionStatus")).toBe(true);
  await app.keyboard.press("mod+f");
  await app.type("id:find", "旧港");
  await app.type("id:replacement", "小港");
  await app.press("全书替换");
  await app.waitFor(
    "匹配章节中包含生成中、待确认或暂不可替换的正文，请先处理后再替换",
  );
  expect(app.shows("id:findConfirm")).toBe(false);
  expect(app.value("id:draft")).toBe("灯塔与旧港。");
  await app.press("id:findClose");
  await app.press("id:chapter-0");
  await app.press("自动生文");
  await app.press("暂停生成");
  await app.waitFor("继续生成");
  await app.press("普通编辑");
  await app.type("id:draft", "");
  await app.keyboard.press("mod+shift+l");
  await app.waitFor("id:wordPickerSearch");
  await app.keyboard.press("escape");
  await app.keyboard.press("mod+shift+/");
  await app.waitFor("id:modelDraft");
  expect(app.requests().length).toBe(1);
});
