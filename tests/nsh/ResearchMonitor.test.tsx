import { test, expect, open } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
import { researchPlan } from "../../src/core/researchPlan";
import { studyHash } from "../../src/exchange/breakdown";

function storage(finished: boolean) {
  const data = initial(),
    owner = data.books[0];
  const source = book(2);
  source.localBookId = 2;
  source.studySource = true;
  source.name = "旧港";
  source.chapters[0].body = "暮色中，渡轮经过海港。";
  data.books.push(source);
  owner.runs.push({
    task: "写作对话",
    model: "fixture",
    time: 9000,
    inputTokens: 0,
    outputTokens: 0,
    applied: false,
    turn: { question: "查拆书进度", thread: "1" },
    output: "已开始拆书。",
  });
  const task = researchPlan(
    source,
    { projectId: 2 },
    "1",
    "fixture",
    false,
    { projectId: "2", scope: "all" },
    [],
    studyHash,
  );
  owner.researchTasks = [task];
  if (finished) {
    task.status = "completed";
    task.chapters[0].output = JSON.stringify({ summary: "渡轮旧事", score: 4 });
    task.report = JSON.stringify({
      editorNotes: "首尾呼应",
      pacingCurve: [{ chapterNo: 1, score: 4, label: "转折" }],
      reusableTechniques: Array.from(
        { length: 22 },
        (_, i) => "写法 " + (i + 1),
      ),
    });
  }
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
test("窄屏拆书任务按原生标题与内容分页，报告不残留 Markdown 语法", async () => {
  const app = await open("../../App.tsx", {
    storage: storage(true),
    width: 736,
    height: 560,
    platform: "macos",
  });
  await app.waitFor("已保存");
  await app.press("Agent 写作");
  await app.waitFor("本机模型 fixture · 已确认 1 章");
  await app.press("查看任务");
  await app.waitFor("剧情细纲");
  await app.waitFor("渡轮旧事");
  await app.waitFor("编辑手记");
  await app.waitFor("首尾呼应");
  expect(app.texts().some((x) => /### |^- 第/m.test(x))).toBe(false);
  expect(app.shows("写法 22")).toBe(false);
  await app.press("下页内容");
  await app.waitFor("写法 22");
  await app.press("上页内容");
  await app.waitFor("编辑手记");
  expect(app.requests().length).toBe(0);
});
test("强制关闭后再打开显示暂停，直接操作需复核，取消不自动重启或发出请求", async () => {
  const app = await open("../../App.tsx", {
    storage: storage(false),
    width: 736,
    height: 560,
    platform: "macos",
  });
  await app.waitFor("已保存");
  await app.press("Agent 写作");
  await app.waitFor("已暂停 · 0 / 1 章");
  await app.press("继续任务");
  await app.waitFor("确认继续任务");
  await app.press("返回");
  await app.press("取消任务");
  await app.waitFor("确认取消任务");
  await app.press("确认取消任务");
  await app.waitFor("已取消，已完成结果保留 · 0 / 1 章");
  await app.wait(350);
  expect(
    decode(app.storage()["library.v1"]!).books[0].researchTasks![0].status,
  ).toBe("cancelled");
  expect(app.requests().length).toBe(0);
});
