import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { studyPlan } from "../../src/core/report";
import { studyHash, projectZip, readProjects } from "../../src/exchange/breakdown";

const opts = { platform: "macos" as const, width: 1250, height: 800 };
const endpoint = "POST http://127.0.0.1:11434/api/generate";
function seed() {
  const d = initial();
  delete d.starterId;
  const b = d.books[0];
  b.name = "回舟";
  b.chapters = Array.from({ length: 3 }, (_, i) => ({
    ...chapter(i + 1),
    title: ["起风", "失信", "归来"][i],
    body: "私有正文" + i,
  }));
  b.studySource = true;
  for (const item of studyPlan(b, studyHash).items) {
    if (item.number === 2) continue;
    item.chapter.studyId = item.number;
    b.runs.push({
      task: "拆解",
      model: "fixture",
      time: 1,
      applied: false,
      inputTokens: 0,
      outputTokens: 0,
      study: item.key,
      studyId: item.number,
      output: JSON.stringify({
        summary: item.number === 1 ? "起雾" : "船到岸",
        score: 3,
        rhythm: [{ label: "悬念", value: "强", desc: "不发送的细节" }],
      }),
    });
  }
  const raw = JSON.stringify(d);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const report = {
  editorNotes: "首尾呼应，渡口的灯照亮了来路。",
  outlineRecovery: [
    { stage: "启程", chapters: "1-3", goal: "寻信", payoff: "返乡" },
  ],
  characterArcs: [{ name: "阿舟", keyChapters: [1, 3], arc: "从等船到掌舵" }],
  foreshadowLedger: [
    { item: "船票", plantChapter: 1, payoffChapter: 3, status: "recovered" },
    { item: "铜铃", plantChapter: 3, status: "pending" },
  ],
  pacingCurve: [
    { chapterNo: 1, score: 2, label: "伏笔" },
    { chapterNo: 3, score: 5, label: "高潮" },
  ],
  reusableTechniques: ["开头留下物证", "结尾回扣"],
};
async function launch(answer: object) {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: seed(),
    network: {
      [endpoint]: { body: { done: true, response: JSON.stringify(answer) } },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "mock");
  await a.press("生成全书报告");
  await a.waitFor("仅使用第1、3章的分析结果");
  expect(a.requests().length).toBe(0);
  return a;
}

test("工作台全书报告只提交已拆摘要，抽屉显示六类信息、强度和原章号，重开与 ZIP 保留", async () => {
  const a = await launch(report);
  await a.press("取消结构化生成");
  expect(a.requests().length).toBe(0);
  await a.press("生成全书报告");
  await a.press("开始生成");
  await a.waitFor("全书拆解报告");
  const body = JSON.parse(a.requests()[0].body!);
  expect(body.system.includes("editorNotes")).toBe(true);
  expect(
    body.prompt.startsWith(
      "【书名】\n回舟\n\n【各章拆解摘要】\n第1章《起风》：起雾；节奏：悬念(强)\n第3章《归来》：船到岸；节奏：悬念(强)\n\n【任务】",
    ),
  ).toBe(true);
  expect(/私有正文|失信|不发送的细节/.test(body.prompt)).toBe(false);
  for (const label of [
    "仅覆盖已拆解的第1、3章",
    "编辑手记",
    "大纲反推",
    "寻信；兑现：返乡",
    "人物弧线",
    "·关键章 1/3",
    "伏笔账本",
    "→ 第3章回收",
    "未回收",
    "爽点强度曲线（1-5）",
    "可复用技巧",
    "结尾回扣",
  ])
    await a.waitFor(label);
  const rect = a.layout("id:studyReportDrawer")!;
  expect(rect.width).toBe(775);
  expect(rect.x + rect.width).toBe(1250);
  expect(a.layout("id:reportFill-3")!.height).toBe(78);
  expect(a.layout("id:reportFill-1")!.height < 32).toBe(true);
  await a.press("id:reportPoint-3");
  await a.waitFor("第3章 高潮（5）");
  await a.keyboard.press("escape");
  await a.waitFor("查看全书报告");
  await a.press("查看全书报告");
  await a.press("id:closeStudyReport");
  expect(a.requests().length).toBe(1);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0];
  const [copy] = readProjects(projectZip(saved));
  expect(studyPlan(copy, studyHash).workbenchReview?.editorNotes).toBe(
    report.editorNotes,
  );
  saved.chapters[2].body += "改写";
  expect(studyPlan(saved, studyHash).workbenchReview).toBe(undefined);
  const b = await open("../../App.tsx", {
    ...opts,
    width: 500,
    height: 475,
    storage: a.storage(),
    network: {},
  });
  await b.waitFor("已保存");
  await b.press("竞品拆书");
  await b.press("进入拆解工作台");
  await b.press("查看全书报告");
  await b.waitFor(report.editorNotes);
  expect(b.layout("id:studyReportDrawer")!.width).toBe(340);
  await b.press("id:studyReportBackdrop", { position: { x: 15, y: 90 } });
  expect(b.shows("全书拆解报告")).toBe(false);
  expect(b.requests().length).toBe(0);
});

test("报告错误引用未拆章不能写入历史或打开抽屉", async () => {
  const a = await launch({
    ...report,
    pacingCurve: [
      { chapterNo: 1, score: 4 },
      { chapterNo: 2, score: 5 },
    ],
  });
  await a.press("开始生成");
  await a.waitFor("已完成 0 / 1 · 拆解字段无效 · 引用了不存在的章节");
  expect(a.shows("全书拆解报告")).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(2);
});

for (const remote of [false, true]) {
  test(
    (remote ? "云端" : "本机") +
      "报告超过 90 秒仍可停止，保留原章节卡并可重新生成",
    async () => {
      const route = remote
        ? "POST https://api.deepseek.com/chat/completions"
        : endpoint;
      const response = JSON.stringify(report);
      const payload = JSON.stringify(
        remote
          ? {
              choices: [
                { message: { content: response }, finish_reason: "stop" },
              ],
            }
          : { done: true, response },
      );
      let calls = 0;
      const a = await open("../../App.tsx", {
        ...opts,
        clock: {},
        storage: seed(),
        network: {
          [route]: () => ({
            body: payload.slice(0, 2),
            parts: [
              { body: payload.slice(2), delay: ++calls === 1 ? 98000 : 95000 },
            ],
          }),
        },
      });
      await a.waitFor("已保存");
      await a.press("id:quick-竞品拆书");
      await a.press("进入拆解工作台");
      await a.type("id:studyModel", remote ? "[远程:deepseek] sample" : "mock");
      async function generate() {
        await a.press("生成全书报告");
        if (remote) {
          await a.press("核对云端请求");
          await a.type("id:remoteKey", "fixture-key-once");
          await a.press("确认发送这一次");
        } else await a.press("开始生成");
      }
      await generate();
      await a.waitUntil(() => a.requests().length === 1);
      await a.clock!.fastForward(91000);
      await a.press("停止生成报告");
      await a.waitFor("已停止生成全书报告");
      await a.clock!.fastForward(10000);
      expect(a.shows("全书拆解报告")).toBe(false);
      expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(
        2,
      );
      await generate();
      await a.waitUntil(() => a.requests().length === 2);
      await a.clock!.fastForward(96000);
      await a.waitFor("全书拆解报告");
      expect(a.requests().length).toBe(2);
    },
  );
}
