import { expect, open, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { newPlan } from "../../src/core/plans";
const route = "POST http://127.0.0.1:11434/api/generate";
const options = { width: 1320, height: 840, platform: "macos" as const };
function plan(model = "isolated", empty = false) {
  const lib = initial();
  lib.books[0].notes = "其他作品的私密笔记";
  lib.books[0].plans = [
    {
      ...newPlan(model),
      step: 3,
      idea: "重返港口",
      chapterTargetWords: "3000",
      settings: "旧港落潮",
      characters: "顾安\n身份：灯塔看守人",
      outline: JSON.stringify({
        title: "候潮",
        volumes: [
          {
            title: "卷一",
            summary: "夜航",
            chapterCount: 1,
            chapters: empty ? [] : [{ title: "雾夜", summary: "寻找渡船" }],
          },
        ],
      }),
      details: empty ? "" : "雾夜｜他从港口出发",
    },
  ];
  return { "library.v1": JSON.stringify(lib) };
}
test("从四步建书进入自动生文并在历史中处理质量确认，模型请求隔离来源作品", async () => {
  const replies = ["风声。", "无可用状态"];
  const a = await open("../../App.tsx", {
    ...options,
    storage: plan(),
    network: {
      [route]: () => ({ body: { done: true, response: replies.shift() } }),
    },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("进入自动生文");
  await a.waitFor("等待确认");
  await a.waitFor("id:workflowPanel");
  await a.wait(350);
  const lib = decode(a.storage()["library.v1"]);
  const owner = lib.books[1];
  expect(owner.workflow?.status).toBe("review_required");
  expect(lib.books[0].plans[0].resultBookId).toBe(owner.localBookId);
  expect(owner.chapters[0].body).toBe("风声。");
  expect(a.requests().length).toBe(1);
  const payload = JSON.parse(a.requests()[0].body!);
  expect(payload.model).toBe("isolated");
  expect(payload.stream).toBe(true);
  expect(payload.prompt.includes("寻找渡船")).toBe(true);
  expect(payload.prompt.includes("旧港落潮")).toBe(true);
  expect(payload.prompt.includes("其他作品的私密笔记")).toBe(false);
  expect(payload.prompt.includes("延续片段的文风，只输出新增正文")).toBe(false);
  const cold = await open("../../App.tsx", {
    ...options,
    storage: a.storage(),
    network: { [route]: { body: { done: true, response: "无可用状态" } } },
  });
  await cold.waitFor("已保存");
  await cold.press("工作流历史");
  await cold.waitFor("处理生成任务");
  await cold.press("处理生成任务");
  await cold.waitFor("接受本章并继续");
  expect(cold.requests().length).toBe(0);
  await cold.press("接受本章并继续");
  await cold.waitFor("全书已完成");
  await cold.wait(280);
  expect(
    decode(cold.storage()["library.v1"]).books[1].workflow?.finishedChapters,
  ).toBe(1);
});
test("仅有卷目标时不插入占位，按规划、细纲、正文顺序启动", async () => {
  const replies = [
    JSON.stringify({ chapters: [{ title: "归舟", summary: "灯火与问候" }] }),
    JSON.stringify({ beats: ["远视", "回望"], endHook: "烟火" }),
    "渡船回港。",
  ];
  const a = await open("../../App.tsx", {
    ...options,
    storage: plan("isolated", true),
    network: {
      [route]: () => ({ body: { done: true, response: replies.shift() } }),
    },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("进入自动生文");
  await a.waitFor("等待确认");
  await a.wait(300);
  const owner = decode(a.storage()["library.v1"]).books[1];
  expect(
    a
      .requests()
      .map((r) => JSON.parse(r.body!).stream)
      .join("/"),
  ).toBe("false/false/true");
  expect(owner.chapters.length).toBe(1);
  expect(owner.chapters[0].title).toBe("归舟");
  expect(owner.chapters[0].prosePlan?.detail.includes("远视")).toBe(true);
  expect(owner.chapters[0].body).toBe("渡船回港。");
});
test("保存的云端模型在作者确认前不能发送，拒绝后暂停且不写稿", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: plan("[远程:deepseek] test-only"),
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("进入自动生文");
  await a.waitFor("核对云端请求 · DeepSeek");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("已暂停");
  await a.wait(300);
  expect(a.requests().length).toBe(0);
  const b = decode(a.storage()["library.v1"]).books[1];
  expect(b.workflow?.status).toBe("paused");
  expect(b.chapters[0].body).toBe("");
});
