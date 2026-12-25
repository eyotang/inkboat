import { test, open, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { studyHash } from "../../src/exchange/breakdown";
const api = "POST http://127.0.0.1:11434/api/generate";
function story() {
  const d = initial();
  d.books[0].name = "星河";
  d.books[0].chapters = ["渡船靠岸", "船票丢了", "旧友重逢"].map((body, i) => ({
    ...chapter(i + 1),
    body,
    title: "渡口" + (i + 1),
  }));
  const first = d.books[0].chapters[0];
  const key = studyHash(
    JSON.stringify({ 章题: first.title, 正文: first.body }),
  );
  first.studyWork = { key, state: "invalid" };
  first.pace = 1;
  return {
    "library.v1": JSON.stringify(d),
    "model.local.scene.agent_indexer": "index-fixture",
    "model.local.scene.analysis": "different-model",
  };
}
const card = (n: number) => ({
  oneLine: "渡口有新客",
  narrativeOrder: n,
  events: [],
  stateChanges: [],
  knowledge: [],
  facts: [],
  threads: [],
  hooks: [{ position: "end", type: "悬念", text: "来者是谁", strength: 3 }],
  payoffs: [{ type: "收获", strength: 4, amplified: false }],
  emotion: { open: "静", peak: "喜", close: "念" },
});
test("拆书索引独立选模，预览无请求，逐章保存与补缺，普通拆解进度不变", async () => {
  let calls = 0;
  const a = await open("../../App.tsx", {
    width: 1410,
    height: 930,
    platform: "macos",
    storage: story(),
    network: {
      [api]: () => ({
        body: {
          done: true,
          response: JSON.stringify(
            [2, 3, 5, 6, 7, 8].includes(++calls)
              ? { summary: "无效" }
              : card(calls === 9 ? 2 : calls === 4 ? 3 : 1),
          ),
        },
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("生成缺少的 3 章");
  await a.waitFor("确认生成章节索引");
  await a.press("下一份材料");
  expect(a.texts().some((t) => t.includes("船票丢了"))).toBe(true);
  await a.press("取消结构化生成");
  expect(a.requests().length).toBe(0);
  await a.press("生成缺少的 3 章");
  await a.press("确认生成章节索引");
  await a.waitFor("生成缺少的 1 章");
  await a.waitFor("章节卡节奏");
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("连续两批章节卡格式错误")),
  );
  expect(calls).toBe(8);
  const attempts = a.requests().filter((r) => r.body!.includes("船票丢了"));
  expect(attempts.every((r) => r.body!.includes("船票丢了"))).toBe(true);
  expect(
    attempts.map((r) => r.body!.includes("上次返回未通过校验")).join(","),
  ).toBe("false,true,false,true,false,true");
  await a.press("生成缺少的 1 章");
  await a.press("确认生成章节索引");
  await a.waitFor("已生成 1 章的章节索引");
  await a.waitFor("章节卡已齐");
  expect(calls).toBe(9);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.chapters[0].studyWork.state).toBe("invalid");
  expect(b.chapters[0].pace).toBe(1);
  expect(b.chapters[1].agentPace.payoffPeak).toBe(4);
  expect(b.runs.length).toBe(0);
  expect(JSON.stringify(a.requests()).includes("index-fixture")).toBe(true);
});
test("拆书索引停止后不采纳迟到响应，重开只列未完成章", async () => {
  let calls = 0;
  const a = await open("../../App.tsx", {
    width: 1440,
    height: 900,
    platform: "macos",
    storage: story(),
    network: {
      [api]: () => ({
        body: '{"done":true,"response":',
        parts: [
          {
            body: JSON.stringify(JSON.stringify(card(++calls))) + "}",
            delay: calls === 2 ? 900 : 20,
          },
        ],
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("生成缺少的 3 章");
  await a.press("确认生成章节索引");
  await a.waitFor("正在生成章节索引 2 / 3");
  await a.wait(100);
  await a.press("停止后续生成并丢弃本次返回");
  await a.wait(1050);
  expect(calls).toBe(2);
  await a.waitFor("生成缺少的 2 章");
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].chapters;
  expect(!!saved[0].agentPace).toBe(true);
  expect(!!saved[1].agentPace).toBe(false);
  await a.press("生成缺少的 2 章");
  await a.waitFor("第 2 章");
});
test("云端章节索引只授权本章一次，格式重试再次确认，取消不发送后续章节", async () => {
  const a = await open("../../App.tsx", {
    width: 1440,
    height: 900,
    platform: "macos",
    storage: {
      ...story(),
      "model.local.scene.agent_indexer": "[远程:deepseek] sample",
    },
    network: {
      "POST https://api.deepseek.com/chat/completions": {
        body: {
          choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("生成缺少的 3 章");
  await a.press("核对云端请求");
  await a.waitFor("Agent 索引 · 《星河》 · 第1章 渡口1");
  expect(a.requests().length).toBe(0);
  await a.type("id:remoteKey", "fixture-index");
  await a.press("确认发送这一次");
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("上次返回未通过校验")),
  );
  expect(a.requests().length).toBe(1);
  expect(a.value("id:remoteKey")).toBe("");
  await a.press("取消请求");
  await a.wait(250);
  expect(a.requests().length).toBe(1);
  expect(JSON.stringify(a.requests()).includes("船票丢了")).toBe(false);
});
test("关闭节奏抽屉丢弃未确认预览，已确认索引继续后台运行，重开不重复发送", async () => {
  let calls = 0;
  const data = story(),
    d = JSON.parse(data["library.v1"]);
  delete d.books[0].chapters[0].pace;
  data["library.v1"] = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    width: 1360,
    height: 880,
    platform: "macos",
    storage: data,
    network: {
      [api]: () => ({
        body: '{"done":true,"response":',
        parts: [
          {
            body: JSON.stringify(JSON.stringify(card(++calls))) + "}",
            delay: calls === 1 ? 1150 : 30,
          },
        ],
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  expect(a.texts().some((t) => t.startsWith("还没有章节卡。"))).toBe(true);
  await a.press("生成缺少的 3 章");
  await a.waitFor("确认生成章节索引");
  await a.keyboard.press("escape");
  expect(a.shows("确认生成章节索引")).toBe(false);
  expect(a.requests().length).toBe(0);
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("生成缺少的 3 章");
  await a.press("确认生成章节索引");
  await a.waitFor("正在生成章节索引 1 / 3");
  await a.press("id:closeStudyPacing");
  await a.waitFor("停止后续生成并丢弃本次返回");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.waitFor("已生成 3 章的章节索引");
  await a.waitFor("id:indexPacingChart");
  expect(calls).toBe(3);
  expect(a.requests().length).toBe(3);
});
for (const cancel of [false, true])
  test(
    "拆书本机索引暂停后" +
      (cancel ? "撤销续建，保留已生成的章节" : "原队列继续，只重试未完成章"),
    async () => {
      let calls = 0;
      const a = await open("../../App.tsx", {
        width: 1410,
        height: 930,
        platform: "macos",
        storage: story(),
        network: {
          [api]: () =>
            [3, 4].includes(++calls)
              ? { status: 503, body: "unavailable" }
              : {
                  body: {
                    done: true,
                    response: JSON.stringify(card(calls === 5 ? 3 : calls)),
                  },
                },
        },
      });
      await a.waitFor("已保存");
      await a.press("id:quick-竞品拆书");
      await a.press("进入拆解工作台");
      await a.press("id:studyMore");
      await a.press("节奏与对比");
      await a.press("生成缺少的 3 章");
      await a.press("确认生成章节索引");
      await a.waitFor("继续索引");
      expect(calls).toBe(4);
      await a.press(cancel ? "取消续建" : "继续索引");
      await a.waitFor(
        cancel ? "已取消续建，保留已生成的章节索引" : "已生成 1 章的章节索引",
      );
      expect(calls).toBe(cancel ? 4 : 5);
      expect(
        JSON.parse(a.storage()["library.v1"]!).books[0].chapters.filter(
          (c: any) => c.agentPace,
        ).length,
      ).toBe(cancel ? 2 : 3);
      expect(!!a.storage()["study.index.queue.v1.1"]).toBe(false);
    },
  );
