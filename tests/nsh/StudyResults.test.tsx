import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { studyPlan } from "../../src/core/report";
import { studyHash } from "../../src/exchange/breakdown";

const opts = { platform: "macos" as const, width: 1250, height: 800 };
function seed() {
  const d = initial();
  delete d.starterId;
  const b = d.books[0];
  b.name = "回舟";
  b.chapters = Array.from({ length: 24 }, (_, i) => ({
    ...chapter(i + 1),
    title: ["起风", "失信", "归来"][i] ?? "沿江行 · " + (i + 1),
    body: "私有正文" + i,
  }));
  b.studySource = true;
  for (const item of studyPlan(b, studyHash).items) {
    const c = b.chapters[item.number - 1];
    c.agentPace = {
      key: item.number === 2 ? studyHash("旧稿") : item.key,
      oneLine: "雾起时渡船离岸，归客发现船上只有一张旧票。",
      info: 1,
      payoffCount: 1,
      payoffPeak: 4,
      payoffTypes: ["揭秘"],
      details: {
        events: ["归客在船舷下发现一张旧船票。", "船夫认出票上的印章。"],
        hooks: ["谁在等这班早已停开的船？"],
        payoffs: ["旧票的落款竟是归客自己的名字。"],
        planted: ["票根缺了一角。"],
        paid: ["铜铃声指向失踪的渡船。"],
      },
    };
    if (item.number !== 1 && item.number !== 3) continue;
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
  b.runs.push({
    ...b.runs[0],
    task: "全书报告",
    studyId: undefined,
    study: studyPlan(b, studyHash).structuredKey,
    output: JSON.stringify(report),
  });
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
test("历史章节卡按有效目录翻页，展开全书报告并转入待发送对话", async () => {
  const a = await open("../../App.tsx", { ...opts, network: {}, storage: seed() });
  await a.waitFor("已保存");
  await a.wait(360);
  await a.press("id:rail-竞品拆书");
  await a.waitFor("进入拆解工作台");
  await a.wait(320);
  await a.press("进入拆解工作台");
  await a.waitFor("查看拆书结果");
  await a.wait(320);
  await a.press("历史章节卡与报告");
  await a.waitFor("1–20 / 23");
  await a.waitFor("谁在等这班早已停开的船？");
  await a.wait(350);
  await a.press("已保存的全书报告");
  await a.waitFor("从等船到掌舵");
  await a.wait(350);
  await a.press("收起全书报告");
  await a.wait(320);
  await a.press("下一页");
  await a.waitFor("21–23 / 23");
  await a.waitFor("沿江行 · 22");
  await a.wait(350);
  await a.press("上一页");
  await a.waitFor("1–20 / 23");
  await a.press("id:closeStudyResults");
  await a.wait(320);
  await a.press("查看拆书结果");
  await a.waitFor("去对话继续分析");
  await a.wait(320);
  await a.press("去对话继续分析");
  await a.waitFor("id:studioQuestion");
  await a.wait(400);
  await a.waitFor("参考书 · 回舟 #1 ×");
  expect(a.shows("没有匹配的本书资料")).toBe(false);
  expect(
    a.value("id:studioQuestion")?.startsWith("@回舟\n\n请读取这本参考书"),
  ).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("旧库仅摘要时仍能读卡、按 Esc 关闭，进入历史拆解或起草报告", async () => {
  const state = JSON.parse(seed()["library.v1"]);
  const b = state.books[0];
  b.runs = b.runs.filter((r: { task: string }) => r.task === "拆解");
  delete b.chapters[0].agentPace.details;
  const raw = JSON.stringify(state);
  const a = await open("../../App.tsx", {
    ...opts,
    network: {},
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.waitFor("进入拆解工作台");
  await a.press("进入拆解工作台");
  await a.waitFor("查看拆书结果");
  await a.press("查看拆书结果");
  await a.setViewport(620, 840);
  await a.wait(320);
  await a.waitFor("旧版仅保留摘要，重新导入原备份可读取详情。");
  await a.waitFor("去对话生成拆书报告");
  await a.keyboard.press("escape");
  await a.wait(300);
  expect(a.shows("id:closeStudyResults")).toBe(false);
  await a.press("查看拆书结果");
  await a.waitFor("历史拆解");
  await a.press("历史拆解");
  await a.waitFor("历史拆解 · 2 条");
  expect(a.requests().length).toBe(0);
});
