import { expect, open, test } from "nsh/test";
import { initial, decode, type Library } from "../../src/core/library";
import { newPlan } from "../../src/core/plans";

const endpoint = "POST http://127.0.0.1:11434/api/generate";

function fixture(step: number) {
  const data = initial();
  data.books[0].notes = "其他作品的笔记";
  data.books[0].plans.push({
    ...newPlan("isolated"),
    step,
    idea: "雨夜",
    outline: JSON.stringify({
      title: "候潮",
      volumes: [{ title: "旧港", summary: "重开港口", chapterCount: 1 }],
    }),
    settings: "潮汐决定船期",
    characters: "角色姓名：顾安\n身份：掌灯人",
  });
  return data;
}

async function launch(data: Library, ...replies: string[]) {
  const a = await open("../../App.tsx", {
    width: 1320,
    height: 840,
    platform: "macos" as const,
    storage: { "library.v1": JSON.stringify(data) },
    network: {
      [endpoint]: () => ({ body: { done: true, response: replies.shift() } }),
    },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  return a;
}
const requests = (a: Awaited<ReturnType<typeof launch>>) =>
  a.requests().map((r) => JSON.parse(r.body!));

test("自定义灵感预览须确认，已填写内容仅在采用后替换，解析失败保留原稿", async () => {
  const data = fixture(0);
  data.promptEdits = {
    "workflow-wizard.inspirationExpand": { text: "依照作者的想法展开。" },
    "workflow-wizard.inspirationRandom": { text: "另起一个故事。" },
    "workflow-wizard.inspirationBody": { text: "用倒叙。" },
    "workflow-wizard.ideaShape": { text: '{"ideaText":"以钟声开场"}' },
    "structured-analysis.system": { text: "格式约定 {{JSON形状}}" },
  };
  const a = await launch(data, '{"ideaText":"钟声响起。"}', '{"error":"失败"}');
  await a.press("扩展成灵感");
  expect(a.requests().length).toBe(0);
  await a.press("确认发送到本机模型");
  await a.waitFor("AI 生成结果");
  expect(a.value("id:plan-idea")).toBe("雨夜");
  const first = requests(a)[0].prompt;
  expect(first.includes('格式约定 {"ideaText":"以钟声开场"}')).toBe(true);
  expect(first.includes("依照作者的想法展开。用倒叙。")).toBe(true);
  expect(first.includes("雨夜")).toBe(true);
  expect(first.includes("潮汐决定船期")).toBe(false);
  expect(first.includes("其他作品的笔记")).toBe(false);
  await a.press("采用");
  expect(a.value("id:plan-idea")).toBe("钟声响起。");
  await a.press("随机来一个");
  expect(a.requests().length).toBe(1);
  await a.press("确认发送到本机模型");
  await a.waitFor("生成失败，请核对模型和返回格式，原稿保留");
  const second = requests(a)[1].prompt;
  expect(second.includes("另起一个故事。用倒叙。")).toBe(true);
  expect(second.includes("钟声响起。")).toBe(false);
  expect(a.value("id:plan-idea")).toBe("钟声响起。");
  await a.waitFor("已保存");
  const b = decode(a.storage()["library.v1"]).books[0];
  expect(b.runs.length).toBe(1);
  expect(b.runs[0].output).toBe("钟声响起。");
  expect(b.runs[0].applied).toBe(true);
});

test("自定义设定调整保留当前要求，收到整套 JSON 也只取当前角色卡", async () => {
  const data = fixture(3);
  data.promptEdits = {
    "workflow-wizard.settingAdjustNote": { text: "保留旧港地名。" },
    "workflow-wizard.settingAdjustFallback": { text: "默认补充一次职业。" },
    "workflow-writer.jsonSystem": { text: "返回 {{JSON形状}} 和 {{补充要求}}" },
  };
  const a = await launch(
    data,
    JSON.stringify({
      worldCards: [{ title: "不采用", content: "不写入" }],
      core: {},
      characters: [{ name: "顾安", identity: "船医" }],
      storylines: [],
    }),
  );
  await a.press("角色卡");
  await a.press("按要求调整设定");
  await a.type("id:plan-adjustment", "改为船医");
  await a.press("预览调整输入");
  expect(a.requests().length).toBe(0);
  await a.press("确认发送到本机模型");
  await a.waitFor("AI 生成结果");
  const prompt = requests(a)[0].prompt;
  expect(prompt.includes("和 保留旧港地名。")).toBe(true);
  expect(prompt.includes("改为船医")).toBe(true);
  expect(prompt.includes("掌灯人")).toBe(true);
  expect(prompt.includes("默认补充一次职业")).toBe(false);
  expect(a.value("id:plan-characters")).toBe("角色姓名：顾安\n身份：掌灯人");
  await a.press("采用");
  expect(a.value("id:plan-characters")).toBe("角色姓名：顾安\n身份：船医");
  await a.press("世界背景");
  expect(a.value("id:plan-settings")).toBe("潮汐决定船期");
  await a.waitFor("已保存");
  const b = decode(a.storage()["library.v1"]).books[0];
  expect(b.runs[0].output).toBe("角色姓名：顾安\n身份：船医");
});

test("无效大纲输出模板在预览前拦截，旧大纲仍可编辑", async () => {
  const data = fixture(2);
  data.promptEdits["workflow-wizard.outlineShape"] = {
    text: '{"title":"标题"}',
  };
  const a = await launch(data);
  await a.press("直接重新生成");
  await a.waitFor("大纲输出结构需要保留书名和 volumes");
  expect(a.shows("确认发送到本机模型")).toBe(false);
  expect(a.requests().length).toBe(0);
  expect(decode(a.storage()["library.v1"]).books[0].plans[0].outline).toBe(
    data.books[0].plans[0].outline,
  );
});

test("自动生文读取章纲与细纲配置，正文、核对、修订分别使用自定义文本和温度", async () => {
  const data = fixture(3);
  data.promptEdits = {
    "workflow-writer.planTask": {
      text: "规划从 {{起始章号}} 开始的 {{数量}} 章",
    },
    "workflow-writer.planNote": { text: "注意航向" },
    "workflow-writer.planFinal": { text: "本卷归港" },
    "workflow-writer.beatsTask": { text: "按时间分拍" },
    "workflow-writer.beatsNote": {
      text: "分 {{拍数}} 段，每段 {{每拍字数}} 字",
    },
    "workflow-writer.contentSystem": {
      text: "篇幅 {{目标字数}} 至 {{上限字数}}",
      temperature: 0,
    },
    "workflow-writer.freshTask": { text: "写满 {{目标字数}} 字" },
    "draft-guard.reviewSystem": { text: "只审人物", temperature: 0.16 },
    "draft-guard.reviewTask": { text: "请列出姓名问题" },
    "draft-guard.reviseSystem": { text: "只改姓名", temperature: 0.57 },
    "draft-guard.reviseTask": { text: "保留旧称" },
    "story-facts.system": { text: "整理本章航线", temperature: 0 },
    "story-facts.task": { text: "只记顾安" },
  };
  const draft =
    "顾安在旧港的雨夜听见了钟声。他把那封没有署名的信藏进斗篷，撑开破伞，沿岸向旧灯塔走去。";
  const a = await launch(
    data,
    JSON.stringify({ chapters: [{ title: "港口", summary: "顾安收到来信" }] }),
    JSON.stringify({ beats: ["推门", "归来"], endHook: "风声" }),
    draft,
    JSON.stringify({
      issues: [
        { type: "name", severity: "high", quote: "顾安", text: "加上称谓" },
      ],
    }),
    draft.replace("顾安", "掌灯人顾安"),
    JSON.stringify({
      facts: [{ kind: "event", text: "顾安提伞", quote: "撑开破伞" }],
    }),
  );
  expect(a.requests().length).toBe(0);
  await a.press("进入自动生文");
  await a.waitFor("等待确认");
  await a.wait(360);
  const payloads = requests(a);
  expect(payloads.length).toBe(5);
  const [plan, beats, chapter, review, revise] = payloads;
  expect(plan.prompt.includes("规划从 1 开始的 1 章")).toBe(true);
  expect(plan.prompt.includes("注意航向")).toBe(true);
  expect(plan.prompt.includes("本卷归港")).toBe(true);
  expect(beats.prompt.includes("按时间分拍")).toBe(true);
  expect(beats.prompt.includes("分 5 段，每段 600 字")).toBe(true);
  expect(chapter.stream).toBe(true);
  expect(chapter.prompt.includes("篇幅 3000 至 3600")).toBe(true);
  expect(chapter.prompt.includes("写满 3000 字")).toBe(true);
  expect(chapter.options.temperature).toBe(0);
  expect(review.prompt.includes("只审人物")).toBe(true);
  expect(review.prompt.includes("请列出姓名问题")).toBe(true);
  expect(review.options.temperature).toBe(0.16);
  expect(revise.prompt.includes("只改姓名")).toBe(true);
  expect(revise.prompt.includes("保留旧称")).toBe(true);
  expect(revise.options.temperature).toBe(0.57);
  expect(payloads.every((x) => !x.prompt.includes("其他作品的笔记"))).toBe(
    true,
  );
  const b = decode(a.storage()["library.v1"]).books[1];
  expect(b.chapters[0].body).toBe(draft.replace("顾安", "掌灯人顾安"));
  await a.press("接受本章并继续");
  await a.waitFor("全书已完成");
  await a.wait(360);
  const all = requests(a);
  expect(all.length).toBe(6);
  expect(all[5].prompt.includes("整理本章航线")).toBe(true);
  expect(all[5].prompt.includes("只记顾安")).toBe(true);
  expect(all[5].prompt.includes("掌灯人顾安")).toBe(true);
  expect(all[5].options.temperature).toBe(0);
  const c = decode(a.storage()["library.v1"]).books[1].chapters[0];
  expect(c.storyPage === undefined).toBe(true);
  expect(c.proposedPage?.text.summary).toBe("顾安提伞");
});
