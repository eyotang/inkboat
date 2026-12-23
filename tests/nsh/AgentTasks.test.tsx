import { open, test, expect } from "nsh/test";
import { decode, initial } from "../../src/core/library";
import { agentEvent } from "../../src/core/agentTasks";
import { newAgentBatch } from "../../src/core/agentBatch";
import { draftRef } from "../../src/core/drafts";
import { studyHash } from "../../src/exchange/breakdown";
import type { Run } from "../../src/core/writing";

const chat = "POST http://127.0.0.1:11434/api/chat";
const opts = { platform: "macos" as const, width: 1216, height: 780 };
const call = (name: string, args: object = {}) => ({
  done: true,
  message: {
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
const answer = (content: string) => ({
  done: true,
  message: { role: "assistant", content },
});
const goals = ["赶至码头", "目送渔船"];
const plan = { steps: goals.map((goal) => ({ goal })) };
const line = "旧船停在月光深处。";

async function prepare(replies: object[]) {
  const script = [call("list_chapters"), call("run_batch", plan), ...replies];
  const app = await open("../../App.tsx", {
    ...opts,
    network: { [chat]: () => ({ body: script.shift() }) },
  });
  await app.waitFor("尚未写入");
  await app.press("Agent 写作");
  await app.type("id:agentModel", "fixture");
  await app.type("id:studioQuestion", "请连写海边两章");
  await app.press("预览本书工具对话");
  await app.press("确认请求工具对话");
  await app.waitFor("本书工具 · 章节目录");
  await app.press("确认回传本次结果");
  await app.waitFor("按此计划批量写作");
  await app.press("按此计划批量写作");
  await app.waitFor("完成后自动接着说，可在任务卡关闭。");
  expect(app.shows("编辑这份连写计划")).toBe(true);
  expect(app.requests().length).toBe(2);
  return app;
}
type Host = Awaited<ReturnType<typeof prepare>>;
async function saved(app: Host) {
  await app.wait(460);
  return decode(app.storage()["library.v1"]!).books[0];
}
function restored() {
  const lib = initial(),
    owner = lib.books[0],
    chapter = owner.chapters[0];
  const request: Run = {
    task: "写作对话",
    model: "fixture",
    time: 5000,
    inputTokens: 0,
    outputTokens: 0,
    applied: false,
    turn: { question: "安排一章", thread: "1" },
    output: "写一章",
    batchGoals: [goals[0]],
    agentMode: "tools",
  };
  const task = newAgentBatch(
    owner.name,
    "1",
    "fixture",
    request.batchGoals!,
    { anchor: request.time, autoContinue: false },
    5001,
  );
  const draft: Run = {
    task: "写作对话",
    model: "fixture",
    time: 5004,
    inputTokens: 0,
    outputTokens: 0,
    applied: false,
    turn: { question: "写第一章", thread: "1" },
    output: line,
    revision: {
      title: chapter.title,
      key: 1,
      base: studyHash(JSON.stringify([chapter.volume, chapter.title, ""])),
    },
  };
  chapter.agentKey = 1;
  request.agentTaskId = task.id;
  task.status = "waiting";
  task.waitingReason = "review";
  task.steps[0] = {
    ...task.steps[0],
    startedAt: 5002,
    status: "review",
    draftId: draftRef(owner, draft)!.draftId,
  };
  owner.agentBatches = [task];
  owner.runs = [
    draft,
    request,
    {
      ...request,
      agentTaskId: undefined,
      time: 4000,
      turn: { thread: "2", question: "另一个故事" },
      output: "暂存提纲",
      batchGoals: undefined,
    },
  ];
  return { lib, task };
}
async function load(lib: ReturnType<typeof initial>, width = opts.width) {
  const raw = JSON.stringify(lib);
  const app = await open("../../App.tsx", {
    ...opts,
    width,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await app.waitFor("已保存");
  await app.press("Agent 写作");
  return app;
}

test("计划按原模型逐章发送，取消确认或切换模型不触发任务", async () => {
  const app = await prepare([]);
  await app.waitFor("第 1 章 · 赶至码头");
  await app.waitFor("第 2 章 · 目送渔船");
  await app.type("id:agentModel", "changed");
  await app.waitFor("当前对话模型已切换，请恢复提案模型或重新生成计划。");
  await app.press("取消批量写作计划");
  expect(app.shows("确认批量写作")).toBe(false);
  expect((await saved(app)).agentBatches?.length ?? 0).toBe(0);
  expect(app.requests().length).toBe(2);
});

test("目标无候选时可以暂停、继续、跳过，关闭自动收尾后只取消余下目标", async () => {
  const app = await prepare([
    answer("先核对人物。"),
    answer("需要补充线索。"),
    answer("第二章需定稿。"),
  ]);
  await app.press("确认批量写作");
  await app.waitFor("等你处理");
  expect(app.requests().length).toBe(3);
  const task = (await saved(app)).agentBatches![0];
  expect(task.autoContinue).toBe(true);
  await app.press("查看连写进度");
  await app.waitFor("1. 赶至码头");
  await app.press("id:task-auto-" + task.id);
  await app.press("id:task-" + task.id + "-pause");
  await app.waitFor("已暂停");
  expect((await saved(app)).agentBatches![0].autoContinue).toBe(false);
  await app.press("id:task-" + task.id + "-resume");
  await app.waitFor("需要补充线索。");
  await app.waitFor("跳过本章");
  await app.press("跳过本章");
  expect(app.requests().length).toBe(4);
  await app.press("确认跳过");
  await app.waitFor("第二章需定稿。");
  await app.waitFor("等你处理");
  expect(app.requests().length).toBe(5);
  await app.press("id:task-" + task.id + "-cancel");
  await app.waitFor("取消批量写作");
  await app.press("返回");
  expect(app.shows("等你处理")).toBe(true);
  await app.press("id:task-" + task.id + "-cancel");
  await app.press("取消批量写作");
  await app.waitFor("已取消");
  const result = await saved(app);
  expect(result.agentBatches![0].steps[0].status).toBe("skipped");
  expect(result.agentBatches![0].status).toBe("cancelled");
  expect(result.chapters[0].body).toBe("");
  expect(app.requests().length).toBe(5);
});

test("恢复批次只展示本会话候选，切换会话和 Esc 都关闭右侧结果且不会生成", async () => {
  const { lib } = restored();
  const app = await load(lib);
  await app.waitFor("查看待采用候选");
  expect(app.shows("对照原文")).toBe(false);
  await app.press("查看待采用候选");
  await app.waitFor("id:agentTaskResult");
  await app.waitFor("对照原文");
  await app.keyboard.press("escape");
  expect(app.shows("id:agentTaskResult")).toBe(false);
  await app.press("查看待采用候选");
  await app.press("id:agentThread-2");
  await app.waitFor("暂存提纲");
  expect(app.shows("id:agentTaskResult")).toBe(false);
  expect(app.shows("查看待采用候选")).toBe(false);
  await app.press("id:agentThread-1");
  await app.waitFor("查看待采用候选");
  expect(app.shows("对照原文")).toBe(false);
  expect(app.requests().length).toBe(0);
});

test("窄窗候选须对照后确认，恢复待审任务和确认采用均不多请求", async () => {
  const { lib, task } = restored();
  const app = await load(lib, 736);
  await app.waitFor("查看待采用候选");
  await app.press("id:task-" + task.id + "-resume");
  await app.waitFor("等你采用");
  await app.press("查看待采用候选");
  await app.waitFor("对照原文");
  expect(app.shows("确认采用候选正文")).toBe(false);
  await app.press("对照原文");
  await app.press("确认采用候选正文");
  await app.waitFor("已采用 1/1 章");
  expect(app.shows("id:agentTaskResult")).toBe(false);
  const owner = await saved(app);
  expect(owner.chapters[0].body).toBe(line);
  expect(owner.agentBatches![0].status).toBe("completed");
  expect(app.requests().length).toBe(0);
});

test("冲突时仍可查看候选，原章受保护", async () => {
  const { lib } = restored();
  lib.books[0].chapters[0].body = "作者刚刚补写。";
  const app = await load(lib);
  await app.waitFor("查看待采用候选");
  await app.press("查看待采用候选");
  await app.waitFor("原章已变化，不能覆盖。请重新读取章节。");
  expect(app.shows("对照原文")).toBe(false);
  expect(app.shows("确认采用候选正文")).toBe(false);
  await app.press("收起任务结果");
  expect((await saved(app)).chapters[0].body).toBe("作者刚刚补写。");
  expect(app.requests().length).toBe(0);
});

test("任务提示替代自动指令，侧栏、搜索和定位保留作者标题与普通提问", async () => {
  const lib = initial(),
    owner = lib.books[0];
  const id = "research-01234567-89ab-cdef-0123-456789abcdef";
  const label = agentEvent("distillation_completed", id, "归潮", "上卷");
  const q = "请整理上卷雨夜的写法";
  const internal = "请在本次平台任务使用内部指令";
  const origin: Run = {
    task: "写作对话",
    model: "fixture",
    time: 5000,
    inputTokens: 0,
    outputTokens: 0,
    applied: false,
    turn: { question: q, thread: "1" },
    output: "已提交任务。",
    agentTaskId: id,
  };
  owner.runs = [
    {
      ...origin,
      time: 5010,
      agentTaskId: undefined,
      turn: { question: internal, thread: "1", event: label },
      output: "已整理成文风技能。",
    },
    origin,
  ];
  const app = await load(lib);
  await app.waitFor(label.label);
  expect(app.texts().join("").includes(internal)).toBe(false);
  expect(app.texts().filter((v) => v === q).length).toBe(3);
  expect(app.texts().filter((v) => v === "砚舟").length).toBe(2);
  await app.press("搜索与管理对话");
  await app.waitFor("打开对话 · " + q);
  await app.type("id:threadQuery", "内部指令");
  await app.waitFor("没有找到相关对话");
  await app.clear("id:threadQuery");
  await app.type("id:threadQuery", "蒸馏完成");
  await app.waitFor("定位任务");
  await app.press("定位任务");
  await app.waitFor("搜索定位 · 第 2 轮 · 任务");
  expect(app.texts().join("").includes(internal)).toBe(false);
  expect(app.requests().length).toBe(0);
});

for (const button of ["停止当前工作", "取消工具对话"]) {
  test(button + " · 宽窄窗切换保留提问并丢弃迟到回复", async () => {
    const app = await open("../../App.tsx", {
      ...opts,
      clock: {},
      network: {
        [chat]: {
          body: '{"done":true,"message":',
          parts: [
            {
              body: '{"role":"assistant","content":"迟到的旧请求。" }}',
              delay: 1500,
            },
          ],
        },
      },
    });
    await app.waitFor("尚未写入");
    await app.press("Agent 写作");
    await app.type("id:agentModel", "fixture");
    await app.type("id:studioQuestion", "不要把问题丢掉");
    await app.press("预览本书工具对话");
    await app.press("确认请求工具对话");
    await app.waitFor("停止当前工作");
    const stop = "id:pauseAgentWork";
    expect(app.shows("执行中")).toBe(true);
    expect(app.layout(stop)?.width).toBe(36);
    expect(app.layout(stop)?.clipped).toBe(false);
    await app.setViewport(540, 680);
    expect(app.shows("执行中")).toBe(false);
    expect(app.layout(stop)?.width).toBe(32);
    expect(app.layout(stop)?.clipped).toBe(false);
    expect(app.shows("取消工具对话")).toBe(true);
    await app.press(button);
    if (button === "停止当前工作")
      await app.waitFor("已停止当前工作，输入已保留");
    await app.wait(1700);
    expect(app.shows(stop)).toBe(false);
    expect(app.shows("id:resumeAgentWork")).toBe(false);
    expect(app.shows("迟到的旧请求。")).toBe(false);
    expect(app.value("id:studioQuestion")).toBe("不要把问题丢掉");
    expect(app.requests().length).toBe(1);
  });
}
