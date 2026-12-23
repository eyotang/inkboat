import { test, open, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { newPlan } from "../../src/core/plans";

const options = { width: 1216, height: 810, platform: "macos" as const };
const route = "POST http://127.0.0.1:11434/api/generate";
const queue = "建立逐章队列 · 仅空白纯文本章";
function fixture(outline: string, step = 2) {
  const l = initial();
  l.books[0].notes = "原作私有设定";
  l.books[0].plans.push({
    ...newPlan("fixture"),
    step,
    outline,
    idea: "海港",
    settings: "孤岛禁航",
    chapterTargetWords: "2400字",
  });
  return { "library.v1": JSON.stringify(l) };
}
test("窄窗手动追加和移除卷章，取消移除后可保留原计划", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    width: 540,
    storage: fixture("归航\n序章"),
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("分卷编辑");
  await a.press("新增分卷");
  await a.press("追加章纲");
  await a.waitFor("2 卷 · 3 章");
  await a.press("移除这一章");
  await a.press("取消移除");
  await a.waitFor("2 卷 · 3 章");
  await a.press("移除这一章");
  await a.press("确认移除");
  await a.waitFor("2 卷 · 2 章");
  await a.press("移除这一卷");
  await a.press("确认移除");
  await a.waitFor("1 卷 · 1 章");
  expect(a.value("id:plan-chapterTitle")).toBe("序章");
  expect(a.requests().length).toBe(0);
});
test("可编辑分卷、恢复所选卷章、按卷建书，核对单章请求后逐章生成", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: fixture(
      "归航\n第一卷 风起｜旧港被封\n第一章 渡口｜启程遇阻\n第二卷 抵岸｜新港开放\n第二章 岸边",
    ),
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.waitFor("2 卷 · 2 章");
  await a.press("分卷编辑");
  expect(a.value("id:plan-volumeTitle")).toBe("第一卷 风起");
  await a.press("id:plan-volume-1");
  expect(a.value("id:plan-chapterTitle")).toBe("第二章 岸边");
  await a.type("id:plan-chapterSummary", "寻找信使");
  await a.type("id:plan-volumeTitle", "重逢");
  await a.press("保存当前进度");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", {
    ...options,
    storage: a.storage(),
    network: { [route]: { body: { done: true, response: "海风渐息" } } },
  });
  await b.waitFor("已保存");
  await b.press("工作流建书");
  await b.waitFor("章节大纲预览");
  expect(b.value("id:plan-chapterSummary")).toBe("寻找信使");
  expect(b.value("id:plan-volumeTitle")).toBe("第二卷 抵岸重逢");
  await b.press("下一步");
  await b.type(
    "id:plan-details",
    "第一章 渡口｜登船失败\n第二章 岸边｜找到故人",
  );
  await b.waitFor("已匹配 2 章细纲，完整内容保存在大纲卡");
  await b.press("按方案建书并编辑");
  await b.waitFor("已保存");
  const book = JSON.parse(b.storage()["library.v1"]).books[1];
  expect(book.volumeNames.join(",")).toBe("第一卷 风起,第二卷 抵岸重逢");
  expect(book.chapters.length).toBe(2);
  expect(book.chapters[1].volume).toBe("第二卷 抵岸重逢");
  expect(book.chapters[1].prosePlan.summary).toBe("寻找信使");
  await b.press("工具");
  await b.type("id:localModel", "fixture");
  await b.press(queue);
  const preview = JSON.stringify({
    卷: "第一卷 风起",
    章题: "第一章 渡口",
    本卷概要: "旧港被封",
    本章规划: "启程遇阻",
    本章细纲: "登船失败",
    全书目标字数: "100万字",
    本章目标字数: "2400字",
    故事视角: "第三人称",
    故事设定: "孤岛禁航",
  });
  await b.waitFor(preview);
  expect(b.requests().length).toBe(0);
  await b.press("确认生成这一章");
  await b.waitFor("采纳并生成下一章");
  const first = JSON.parse(b.requests()[0].body!).prompt;
  expect(first.endsWith(preview)).toBe(true);
  expect(/原作私有设定|新港开放|寻找信使|找到故人/.test(first)).toBe(false);
  await b.press("采纳并生成下一章");
  await b.waitFor("采纳至对应空章");
  const second = JSON.parse(b.requests()[1].body!).prompt;
  expect(
    ["寻找信使", "找到故人", "新港开放", "第二卷 抵岸重逢"].every((v) =>
      second.includes(v),
    ),
  ).toBe(true);
  expect(/旧港被封|登船失败|海风渐息/.test(second)).toBe(false);
  await b.waitFor("已保存");
  const c = await open("../../App.tsx", { ...options, storage: b.storage() });
  await c.waitFor("已保存");
  await c.press("继续写作");
  await c.press("工具");
  await c.waitFor("采纳至对应空章");
  expect(c.requests().length).toBe(0);
  await c.press("采纳至对应空章");
  await c.waitFor("已保存");
  const ending = JSON.parse(c.storage()["library.v1"]).books[1].chapters;
  expect(ending.every((x: { body: string }) => x.body === "海风渐息")).toBe(
    true,
  );
});
test("旧稿 201 章分卷可建书，不把卷题写成正文占位章", async () => {
  const outline = [
    "海港",
    "第一卷",
    ...Array.from({ length: 200 }, (_, i) => "第" + (i + 1) + "章"),
    "第二卷",
    "第201章",
  ].join("\n");
  const a = await open("../../App.tsx", {
    ...options,
    storage: fixture(outline, 3),
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.waitFor("《海港》 · 2 卷 · 201 章");
  await a.press("按方案建书并编辑");
  await a.waitFor("已保存");
  const chapters = JSON.parse(a.storage()["library.v1"]).books[1].chapters;
  expect(chapters.length).toBe(201);
  expect(chapters[200].title).toBe("第201章");
  expect(chapters[200].volume).toBe("第二卷");
  expect(a.requests().length).toBe(0);
});
