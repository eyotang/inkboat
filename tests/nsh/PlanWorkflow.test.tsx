import { open, expect, test } from "nsh/test";
import { initial } from "../../src/core/library";
import { newPlan } from "../../src/core/plans";
const options = { width: 1216, height: 780, platform: "macos" as const };
const endpoint = "POST http://127.0.0.1:11434/api/generate";
function storage(step = 3, model = "fixture") {
  const library = initial();
  library.books[0].plans.push({
    ...newPlan(model),
    step,
    idea: "夜航",
    outline:
      "归航\n第一卷 旧港｜故人\n第一章 来信｜守塔人收到来信\n第二章 灯塔",
    settings: "大雨封港",
  });
  return { "library.v1": JSON.stringify(library) };
}
test("宽窄窗口的方向栏、写作参数与固定底栏；灵感修改保留独立创作重点", async () => {
  for (const width of [1512, 900]) {
    const a = await open("../../App.tsx", {
      ...options,
      width,
      height: width === 1512 ? 875 : 780,
    });
    await a.waitFor("尚未写入");
    await a.press("工作流建书");
    await a.waitFor("灵感输入");
    const first = a.layout("id:plan-platform")!,
      tags = a.layout("id:plan-tags")!,
      next = a.layout("下一步")!;
    expect(width === 1512 ? first.y === tags.y : tags.y > first.y).toBe(true);
    expect(next.clipped).toBe(false);
    expect(a.layout("查看工作流历史")!.y < first.y).toBe(true);
    await a.type("id:plan-idea", "旧港");
    await a.press("下一步");
    expect(a.value("id:plan-sellingPoint")).toBe("旧港");
    await a.press("返回修改");
    await a.type("id:plan-idea", "来信");
    await a.press("下一步");
    expect(a.value("id:plan-sellingPoint")).toBe("旧港来信");
    await a.type("id:plan-sellingPoint", "保留冒险线");
    await a.press("上一步");
    await a.type("id:plan-idea", "风起");
    await a.press("下一步");
    expect(a.value("id:plan-sellingPoint")).toBe("旧港来信保留冒险线");
    expect(a.layout("下一步")!.y).toBe(next.y);
    expect(a.requests().length).toBe(0);
  }
});
test("未配置模型时可手填大纲和多页设定，建立断点后能从历史继续", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("工作流建书");
  await a.type("id:plan-idea", "泊舟");
  await a.press("下一步");
  await a.press("下一步");
  await a.waitFor("大纲生成未完成");
  await a.press("手动填写大纲");
  await a.type("id:plan-outline", "归航\n第一卷\n守灯\n来信");
  await a.press("下一步");
  await a.press("手动填写设定");
  await a.type("id:plan-settings", "日落封港");
  await a.press("核心设定");
  await a.type("id:plan-coreSetting", "每月放行一次");
  await a.press("角色卡");
  await a.type("id:plan-characters", "守灯人");
  await a.press("故事线");
  await a.type("id:plan-storylines", "夜渡");
  await a.press("世界背景");
  expect(a.value("id:plan-settings")).toBe("日落封港");
  await a.press("进入自动生文");
  await a.waitFor("确认生成这一章");
  await a.waitFor("已保存");
  const book = JSON.parse(a.storage()["library.v1"]).books[1];
  expect(book.chapters.length).toBe(2);
  expect(
    book.chapters.every((chapter: { step: unknown }) => !!chapter.step),
  ).toBe(true);
  expect(
    ["日落封港", "每月放行一次", "守灯人", "夜渡"].every((v) =>
      book.prosePlan.settings.includes(v),
    ),
  ).toBe(true);
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("工作流历史");
  await b.waitFor("已暂停");
  await b.press("id:workflowStatus");
  await b.press("已暂停");
  await b.press("查看逐章断点");
  await b.waitFor("确认生成这一章");
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("历史新建不误续上一个草稿，筛选、清除与删除按方案生效", async () => {
  const a = await open("../../App.tsx", { ...options, storage: storage(2) });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("历史记录");
  await a.press("创建工作流");
  expect(a.value("id:plan-idea")).toBe("");
  await a.type("id:plan-idea", "另一个渡口");
  await a.press("保存当前进度");
  await a.press("历史记录");
  await a.press("已完成");
  await a.waitFor("没有匹配的方案");
  await a.press("清空筛选");
  await a.press("id:workflowBook");
  await a.press("未建书");
  await a.type("id:workflowFind", "另一个");
  await a.press("删除");
  await a.press("保留方案");
  await a.press("删除");
  await a.press("确认删除方案");
  await a.waitFor("没有匹配的方案");
  await a.waitFor("已保存");
  const plans = JSON.parse(a.storage()["library.v1"]).books[0].plans;
  expect(plans.length).toBe(1);
  expect(plans[0].idea).toBe("夜航");
  expect(a.requests().length).toBe(0);
});
test("调整仅覆盖选中的设定，采用前候选不改原文", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: storage(),
    network: {
      [endpoint]: { body: { done: true, response: "纪灯，海关守卫" } },
    },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("角色卡");
  await a.type("id:plan-characters", "纪灯");
  await a.press("按要求调整设定");
  await a.type("id:plan-adjustment", "补充职业");
  await a.press("预览调整输入");
  expect(a.requests().length).toBe(0);
  await a.press("确认发送到本机模型");
  await a.waitFor("AI 生成结果");
  expect(a.value("id:plan-characters")).toBe("纪灯");
  expect(a.requests()[0].body!.includes("补充职业")).toBe(true);
  await a.press("采用");
  expect(a.value("id:plan-characters")).toBe("纪灯，海关守卫");
  await a.press("世界背景");
  expect(a.value("id:plan-settings")).toBe("大雨封港");
});
test("生成途中停止后忽略迟到回复，历史可按停止状态找回", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: storage(),
    network: {
      [endpoint]: {
        body: '{"done":true,"response":',
        parts: [{ body: '"新世界"}', delay: 550 }],
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("重新生成设定");
  await a.press("确认发送到本机模型");
  await a.waitFor("停止生成");
  await a.press("历史记录");
  await a.press("停止生成");
  await a.wait(800);
  await a.waitFor("已停止");
  await a.press("继续方案");
  expect(a.value("id:plan-settings")).toBe("大雨封港");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
test("大纲推荐书名、世界概览和亮点可编辑，新设定分区后写入逐章计划", async () => {
  const l = initial();
  const raw = JSON.stringify({
    titleOptions: [
      { id: "1", name: "江上" },
      { id: "2", name: "夜航" },
    ],
    selectedTitleId: "1",
    storyHook: "风暴",
    worldItems: ["偏远渔村"],
    volumes: [{ title: "第一卷 风起", chapters: [{ title: "第一章 渡口" }] }],
  });
  l.books[0].plans.push({
    ...newPlan("fixture"),
    step: 2,
    idea: "夜航",
    outline: raw,
  });
  const response =
    "【世界背景】\n临海小城\n【核心设定】\n七日一潮\n【角色卡】\n船长\n【故事线】\n解开潮汐之谜";
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(l) },
    network: { [endpoint]: { body: { done: true, response } } },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("分卷编辑");
  await a.press("id:plan-title-option-1");
  expect(a.value("id:plan-bookTitle")).toBe("夜航");
  await a.type("id:plan-hook", "与灯塔");
  await a.type("id:plan-world", "\n北部港口");
  await a.press("下一步");
  expect(a.requests().length).toBe(0);
  await a.press("确认发送到本机模型");
  await a.waitFor("已填入，可修改");
  const prompt = JSON.parse(a.requests()[0].body!).prompt;
  expect(
    ["与灯塔", "北部港口", "【世界背景】"].every((v) => prompt.includes(v)),
  ).toBe(true);
  expect(a.value("id:plan-settings")).toBe("临海小城");
  await a.press("核心设定");
  expect(a.value("id:plan-coreSetting")).toBe("七日一潮");
  await a.press("按方案建书并编辑");
  await a.waitFor("已保存");
  const book = JSON.parse(a.storage()["library.v1"]).books[1];
  expect(book.name).toBe("夜航");
  expect(book.prosePlan.settings.includes("解开潮汐之谜")).toBe(true);
});
test("模型返回无效大纲后保留草稿，历史标为需要处理并可回到原步骤", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: storage(2),
    network: { [endpoint]: { body: { done: true, response: "缺少分章" } } },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("直接重新生成");
  await a.press("确认发送到本机模型");
  await a.waitFor("生成失败，请核对模型和返回格式，原稿保留");
  await a.press("历史记录");
  await a.press("需要处理");
  await a.press("继续方案");
  expect(a.value("id:plan-outline")?.includes("守塔人收到来信")).toBe(true);
  expect(a.requests().length).toBe(1);
});
