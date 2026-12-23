import { expect, open, test } from "nsh/test";
import { initial, chapter, decode, type Library } from "../../src/core/library";
import { createTask } from "../../src/core/workflowTask";
const generate = "POST http://127.0.0.1:11434/api/generate";

function fixture(review = false) {
  const data = initial(),
    b = data.books[0];
  b.name = "落潮以后";
  b.workflowModel = "local";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "灯塔",
    targetWords: "1800",
    chapterTargetWords: "60",
    volumes: [{ title: "第一卷", summary: "旧港风云", chapterCount: 2 }],
    worldItems: ["江海交界的旧港"],
  };
  b.chapters = [1, 2].map((n) => ({
    ...chapter(n),
    workflowId: "ch" + n,
    prosePlan: {
      summary: n === 1 ? "抵达旧港" : "灯塔失火",
      detail: "风雨将至",
      expanded: true,
    },
  }));
  b.cards.push({
    kind: "角色",
    title: "掌灯人",
    content: "守着港口",
    removed: false,
  });
  if (review) {
    const c = b.chapters[1];
    c.body = "旧稿";
    c.workflowIncomplete = true;
    b.chapters[0].body = "海边。";
    b.workflow = {
      ...createTask("local", 1),
      status: "review_required",
      currentChapterId: "ch2",
      currentChapterTitle: c.title,
      chapterNo: 2,
      finishedChapters: 1,
      totalChapters: 2,
      progress: 50,
      stage: "请确认本章",
      review: { issues: ["缺少结尾"], summary: "检查叙事" },
      logs: [{ time: "13:48:01", text: "已写入旧稿" }],
    };
  }
  return data;
}
async function desk(
  data: Library,
  width = 1216,
  height = 780,
  delay = 0,
  replies: string[] = [],
) {
  const a = await open("../../App.tsx", {
    width,
    height,
    platform: "macos",
    network: {
      [generate]: () => ({
        body: { done: true, response: replies.shift() ?? "港口。" },
        delay,
      }),
    },
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type App = Awaited<ReturnType<typeof desk>>;
async function read(a: App) {
  await a.wait(350);
  return decode(a.storage()["library.v1"]).books[0];
}
test("自动生文与普通编辑可来回切换，规则草稿跨面板保留，模型按书指定", async () => {
  const a = await desk(fixture());
  await a.compose("id:draft", "hai");
  expect(a.enabled("id:workflowEntry")).toBe(false);
  await a.compose("id:draft", "");
  await a.press("自动生文");
  await a.waitFor("开始生成");
  expect(a.layout("id:workflowPanel")!.width).toBe(384);
  expect(a.layout("id:workflowRail")!.width).toBe(48);
  expect(a.layout("id:draft")!.clipped).toBe(false);
  expect(a.layout("role:button[历史]")!.clipped).toBe(false);
  expect(a.layout("开始生成")!.clipped).toBe(false);
  await a.press("id:workflow-规则");
  await a.type("id:workflowRules", "每一章都描写天气");
  await a.press("id:workflow-大纲");
  await a.waitFor("旧港风云");
  expect(a.layout("id:workflowPanel")!.width).toBe(400);
  await a.press("id:workflow-角色");
  await a.waitFor("掌灯人");
  await a.press("id:workflow-世界");
  await a.waitFor("江海交界的旧港");
  await a.press("id:workflow-任务");
  expect(a.enabled("开始生成")).toBe(false);
  await a.press("写作规则尚未保存，前往核对");
  expect(a.value("id:workflowRules")).toBe("每一章都描写天气");
  await a.press("保存并应用");
  await a.press("调整生文模型");
  await a.press("跟随正文模型");
  await a.type("id:workflowModel", "local-test");
  await a.press("保存并应用");
  await a.press("收起面板");
  expect(a.shows("id:workflowPanel")).toBe(false);
  expect(a.shows("id:workflowRail")).toBe(true);
  await a.press("普通编辑");
  await a.waitFor("id:rail-妙笔");
  const b = await read(a);
  expect(b.workflowModel).toBe("local-test");
  expect(b.prosePlan?.writingRules).toBe("每一章都描写天气");
  expect(a.requests().length).toBe(0);
});

test("窄屏抽屉支持按 Esc 收起，复核可定位当前章并保留最新改稿", async () => {
  const a = await desk(fixture(true), 494, 530);
  await a.press("自动生文");
  await a.waitFor("本章需要确认");
  expect(a.layout("id:workflowDrawer")!.clipped).toBe(false);
  expect(a.shows("50%")).toBe(true);
  await a.press("补充要求（选填）");
  await a.type("id:workflowFeedback", "仅在重写时发送");
  await a.keyboard.press("escape");
  expect(a.shows("id:workflowDrawer")).toBe(false);
  await a.press("自动生文");
  expect(a.value("id:workflowFeedback")).toBe("仅在重写时发送");
  await a.press("在正文中修改");
  expect(a.value("id:draft")).toBe("旧稿");
  await a.type("id:draft", "改后稿");
  await a.press("自动生文");
  await a.press("接受本章并继续");
  await a.waitFor("全书已完成");
  const b = await read(a);
  expect(b.chapters[1].body.includes("改后稿")).toBe(true);
  expect(b.chapters[0].body).toBe("海边。");
  expect(b.workflow?.status).toBe("succeeded");
  expect(b.prosePlan?.writingRules).toBe(undefined);
  expect(JSON.stringify(a.requests()).includes("仅在重写时发送")).toBe(false);
});

test("只在点击开始后发出生成请求，切回普通编辑仍能暂停、恢复和停止后台任务", async () => {
  const a = await desk(fixture(), 1216, 780, 4500);
  await a.press("自动生文");
  expect(a.requests().length).toBe(0);
  expect(a.shows("待生成 2 章")).toBe(true);
  await a.press("开始生成");
  await a.waitFor("暂停生成");
  await a.wait(350);
  expect(a.requests().length).toBe(1);
  await a.press("普通编辑");
  await a.waitFor("id:rail-妙笔");
  await a.press("自动生文");
  await a.press("暂停生成");
  await a.waitFor("继续生成");
  expect((await read(a)).workflow?.status).toBe("paused");
  await a.press("继续生成");
  await a.waitFor("暂停生成");
  await a.wait(350);
  expect(a.requests().length).toBe(2);
  await a.press("停止自动生成");
  await a.waitFor("已停止");
  const stopped = await read(a);
  expect(stopped.workflow?.status).toBe("canceled");
  expect(stopped.chapters.every((c) => !c.body)).toBe(true);
  await a.press("书架");
  await a.waitFor("继续写作");
  await a.press("继续写作");
  await a.waitFor("id:rail-妙笔");
  expect(a.shows("id:workflowPanel")).toBe(false);
  expect(a.requests().length).toBe(2);
});
test("新剧情先核对，放弃时章纲正文不变，重写要求须勾选才写入规则", async () => {
  const next = JSON.stringify({ title: "潮来", summary: "暗潮汹涌" }),
    a = await desk(fixture(true), 1216, 780, 0, [
      next,
      next,
      JSON.stringify({ beats: ["风紧", "雾散"], endHook: "灯灭" }),
      "新稿。",
    ]);
  await a.press("自动生文");
  await a.press("补充要求（选填）");
  await a.type("id:workflowFeedback", "让潮声远去");
  await a.press("重写剧情与正文");
  await a.waitFor("确认剧情章纲");
  expect(a.shows("暗潮汹涌")).toBe(true);
  await a.press("丢弃新章纲");
  await a.waitFor("本章需要确认");
  const original = await read(a);
  expect(original.chapters[1].prosePlan?.summary).toBe("灯塔失火");
  expect(original.chapters[1].body).toBe("旧稿");
  expect(original.prosePlan?.writingRules).toBe(undefined);
  await a.press("补充要求（选填）");
  expect(a.value("id:workflowFeedback")).toBe("");
  await a.type("id:workflowFeedback", "灯塔在雾里");
  await a.press("同时加入写作规则（以后每章都遵守）");
  await a.press("重写剧情与正文");
  await a.waitFor("确认剧情章纲");
  await a.press("确认章纲并生成正文");
  await a.waitFor("本章需要确认");
  const changed = await read(a);
  expect(changed.chapters[1].prosePlan?.summary).toBe("暗潮汹涌");
  expect(changed.chapters[1].history.includes("旧稿")).toBe(true);
  expect(changed.chapters[1].body).toBe("新稿。");
  expect(changed.prosePlan?.writingRules).toBe("灯塔在雾里");
});
test("已写章节可单独重写，确认后不自动生成下一章", async () => {
  const data = fixture();
  data.books[0].chapters[0].body = "原文";
  const a = await desk(data, 1216, 780, 0, ["海风刮起。"]);
  await a.press("自动生文");
  await a.press("id:workflow-重写");
  await a.type("id:workflowRewriteText", "海风更急");
  await a.press("同时加入写作规则");
  await a.press("开始重写");
  await a.waitFor("接受本章");
  expect(a.shows("100%")).toBe(true);
  await a.press("接受本章");
  await a.waitFor("本章重写完成");
  const b = await read(a);
  expect(b.chapters[0].body).toBe("海风刮起。");
  expect(b.chapters[0].history.includes("原文")).toBe(true);
  expect(b.chapters[1].body).toBe("");
  expect(b.workflow?.single).toBe(true);
  expect(b.prosePlan?.writingRules).toBe("海风更急");
  expect(a.shows("继续生成")).toBe(true);
});

test("段落修改按 UTF-16 位置区分重复段，先展示候选，放弃和应用分别生效", async () => {
  const lib = fixture(true);
  const sample = "引子🌙\r\n\r\n　　旧港。\n\n　　旧港。\n\n船离开了。";
  lib.books[0].chapters[1].body = sample;
  lib.books[0].workflow!.review!.issues = ["重复用词\n第 3 段"];
  const a = await desk(lib, 1216, 780, 0, ["试稿。", "钟声响起。"]);
  await a.press("自动生文");
  await a.press("AI 修改此段");
  await a.waitFor("第 3 / 4 段");
  await a.press("上一段");
  await a.waitFor("第 2 / 4 段");
  await a.press("下一段");
  await a.type("id:workflowPolishNote", "补上听觉");
  expect(a.requests().length).toBe(0);
  await a.press("生成段落候选");
  await a.waitFor("试稿。");
  await a.press("放弃候选");
  expect((await read(a)).chapters[1].body).toBe(sample);
  await a.press("AI 修改此段");
  await a.press("生成段落候选");
  await a.waitFor("钟声响起。");
  expect((await read(a)).chapters[1].body).toBe(sample);
  await a.press("应用到本段");
  await a.waitFor("段落已更新，请确认本章");
  const owner = await read(a);
  expect(owner.chapters[1].body).toBe(
    "引子🌙\r\n\r\n　　旧港。\n\n　　钟声响起。\n\n船离开了。",
  );
  expect(owner.workflow?.status).toBe("review_required");
  expect(owner.chapters[1].history.includes(sample)).toBe(true);
  expect(a.requests().length).toBe(2);
});

test("单章重写仅提供停止，重开后可丢弃候选并恢复原稿", async () => {
  const data = fixture();
  data.books[0].chapters[0].body = "夜里的灯塔";
  const a = await desk(data, 1216, 780, 500, ["新稿。"]);
  await a.press("自动生文");
  await a.press("id:workflow-重写");
  await a.press("开始重写");
  await a.waitFor("停止重写");
  expect(a.shows("暂停生成")).toBe(false);
  await a.waitFor("丢弃重写并恢复原稿");
  expect(a.shows("继续生成")).toBe(false);
  expect((await read(a)).chapters[0].body).toBe("新稿。");
  const recovered = await desk(decode(a.storage()["library.v1"]));
  await recovered.press("自动生文");
  await recovered.press("丢弃重写并恢复原稿");
  await recovered.waitFor("已恢复重写前原稿");
  const owner = await read(recovered);
  expect(owner.workflow?.status).toBe("canceled");
  expect(owner.chapters[0].body).toBe("夜里的灯塔");
  expect(owner.chapters[1].body).toBe("");
  expect(recovered.requests().length).toBe(0);
});

test("运行中按字段保存文风、视角与作品设定，跨面板草稿互不覆盖", async () => {
  const data = fixture();
  const original = data.books[0].prosePlan!;
  original.settings =
    "旧港\n\n【核心设定】\n灯塔须常亮\n\n【故事线】\n守住航线";
  original.writingRules = "规".repeat(1100);
  const a = await desk(data, 1216, 780, 15000);
  await a.press("自动生文");
  await a.press("开始生成");
  await a.waitFor("暂停生成");
  await a.press("id:workflow-规则");
  expect(a.value("id:workflowRules")?.length).toBe(1100);
  await a.type("id:workflowWritingStyle", "少用感叹句");
  await a.press("id:workflowNarrativeStyleSelect");
  await a.press("双线交织");
  await a.press("id:workflowPerspectiveSelect");
  await a.press("第一人称");
  await a.press("id:workflow-作品");
  expect(a.value("id:workflowCoreSetting")).toBe("灯塔须常亮");
  expect(a.value("id:workflowStoryLine")).toBe("守住航线");
  await a.type("id:workflowCoreSetting", "，不可熄灭");
  await a.type("id:workflowStoryLine", "，找到渔民");
  await a.press("id:workflowPlatformSelect");
  await a.press("番茄小说");
  await a.press("id:workflowCategorySelect");
  await a.press("悬疑");
  await a.press("保存并应用");
  await a.waitFor("已保存，自下一章生效。");
  const first = await read(a);
  expect(first.profile?.platform).toBe("番茄小说");
  expect(first.profile?.category).toBe("悬疑");
  expect(first.prosePlan?.writingStyle).toBe(undefined);
  await a.press("id:workflow-规则");
  expect(a.value("id:workflowWritingStyle")).toBe("少用感叹句");
  await a.press("保存并应用");
  await a.press("id:workflow-任务");
  expect(a.shows("暂停生成")).toBe(true);
  await a.press("暂停生成");
  const final = (await read(a)).prosePlan!;
  expect(final.settings).toBe(original.settings);
  expect(final.writingRules).toBe(original.writingRules);
  expect(final.coreSetting).toBe("灯塔须常亮，不可熄灭");
  expect(final.storyLine).toBe("守住航线，找到渔民");
  expect(final.writingStyle).toBe("少用感叹句");
  expect(final.narrativeStyle).toBe("双线交织");
  expect(final.perspective).toBe("第一人称");
});
test("已有正文的书允许重写，切换模型前须确认，取消不覆盖其他修改", async () => {
  const data = fixture();
  for (const c of data.books[0].chapters) c.body = "原稿";
  const a = await desk(data, 910, 720);
  await a.press("自动生文");
  await a.waitFor("重写本章");
  expect(a.shows("开始生成")).toBe(false);
  await a.press("id:workflow-作品");
  await a.type("id:workflowStoryLine", "塔楼上的暗影");
  await a.press("跟随正文模型");
  await a.press("保存并应用");
  await a.waitFor("确认切换写作模型");
  await a.press("取消切换");
  expect(a.value("id:workflowModel")).toBe("local");
  expect(a.value("id:workflowStoryLine")).toBe("塔楼上的暗影");
  await a.press("跟随正文模型");
  await a.type("id:workflowModel", "fixture");
  await a.press("保存并应用");
  await a.press("切换并保存");
  const owner = await read(a);
  expect(owner.workflowModel).toBe("fixture");
  expect(owner.prosePlan?.storyLine).toBe("塔楼上的暗影");
  expect(owner.chapters.every((c) => c.body === "原稿")).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("自动生文收起侧栏后仍不触发写作补全，切回普通编辑再启用", async () => {
  const data = fixture();
  const a = await open("../../App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    clock: {},
    network: {
      [generate]: {
        body:
          JSON.stringify({
            done: true,
            response: "船来了。",
            done_reason: "stop",
            eval_count: 4,
          }) + "\n",
      },
    },
    storage: {
      "library.v1": JSON.stringify(data),
      "model.local.remembered": "fiction",
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("自动生文");
  await a.waitFor("开始生成");
  await a.press("收起面板");
  await a.type("id:draft", "夜里风雨很大，渡口的船全都回来了。");
  await a.keyboard.press("mod+/");
  await a.wait(2400);
  expect(a.requests().length).toBe(0);
  await a.press("普通编辑");
  await a.type("id:draft", "只有阿川还等着最后一班客船。");
  await a.waitFor("id:inlineGhost");
  expect(a.requests().length).toBe(1);
});
