import { expect, open, test } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

const options = { width: 1320, height: 820, platform: "macos" as const };

test("目录按卷折叠、筛选、建空卷并移章，重开仍保留所选稿件", async () => {
  const data = initial();
  const b = data.books[0];
  b.chapters[0].body = "夜雨";
  b.chapters.push({ ...chapter(2), body: "关山风" });
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("第一卷");
  expect(app.shows("id:chapter-0")).toBe(false);
  await app.press("第一卷");
  await app.type("id:bookSearch", "第2章");
  expect(app.shows("id:chapter-0")).toBe(false);
  expect(app.shows("id:chapter-1")).toBe(true);
  await app.press("清除搜索");
  await app.press("id:chapter-1");
  await app.press("新建卷");
  await app.type("id:directoryVolume", "第二卷");
  await app.press("创建卷");
  await app.waitFor("第二卷");
  await app.drag("id:chapter-drag-1", "id:volume-1");
  await app.waitFor("已保存");
  const selected = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(selected.chapters[selected.index].volume).toBe("第二卷");
  const next = await open("../../App.tsx", { ...options, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("关山风");
  await next.press("role:button[在卷中新建章节 · 第二卷]");
  expect(next.value("id:draft")).toBe("");
  await next.waitFor("已保存");
  expect(
    JSON.parse(next.storage()["library.v1"]).books[0].chapters[2].volume,
  ).toBe("第二卷");
});

test("写作台字号、打字音和敏感词可从工具栏直接设置，重开保留", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "海阔凭鱼跃。");
  await app.press("字体");
  expect(app.layout("字号增大")?.clipped).toBe(false);
  await app.press("字号增大");
  await app.waitFor("字号 · 17");
  await app.press("完成");
  await app.press("偏好");
  await app.scroll("id:writingPrefScroll",420);
  expect(app.layout("网格线")?.clipped).toBe(false);
  await app.press("网格线");
  await app.scroll("id:writingPrefScroll",-1000);
  await app.press("茶轴机械键");
  await app.press("完成");
  await app.press("敏感词");
  await app.type("id:writingTerms", "海阔");
  await app.press("检测本章");
  await app.waitFor("海阔 × 1 · 首见第 1 行");
  await app.press("完成");
  await app.press("本地保存");
  await app.waitFor("已保存");
  const prefs = JSON.parse(app.storage()["library.v1"]).preferences;
  expect(prefs.fontSize).toBe(17);
  expect(prefs.grid).toBe(true);
  expect(prefs.tone).toBe(2);
  const next = await open("../../App.tsx", { ...options, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("敏感词");
  await next.waitFor("海阔 × 1 · 首见第 1 行");
  expect(next.requests().length).toBe(0);
});

test("右栏可直达大纲、故事线、角色、词库、妙笔和同步预览", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "夜雨");
  await app.press("id:rail-大纲");
  await app.press("id:ref-新建大纲");
  await app.type("id:ref-title", "出海");
  await app.press("id:rail-故事线");
  await app.waitFor("收起关系图");
  await app.press("id:rail-角色");
  await app.waitFor("id:loreAdd");
  await app.press("id:rail-词库");
  await app.waitFor("id:wordLibrarySearch");
  await app.press("id:rail-妙笔");
  await app.waitFor("收起妙笔");
  await app.press("id:rail-预览");
  expect(app.layout("id:phoneText")?.clipped).toBe(false);
  await app.type("id:draft", "风声");
  await app.waitFor("夜雨风声");
  await app.press("收起预览");
  expect(app.value("id:draft")).toBe("夜雨风声");
  expect(app.requests().length).toBe(0);
});

test("空书建首卷不产生占位章节，首次落笔写入首卷", async () => {
  const data = initial();
  data.books[0].chapters = [];
  data.books[0].volumeNames = [];
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("新建卷");
  await app.type("id:directoryVolume", "卷一·雪原");
  await app.press("创建卷");
  await app.waitFor("已保存");
  const read = () => JSON.parse(app.storage()["library.v1"]).books[0];
  expect(read().chapters.length).toBe(0);
  await app.type("id:draft", "初雪");
  await app.waitFor("已保存");
  expect(read().chapters.length).toBe(1);
  expect(read().chapters[0].volume).toBe("卷一·雪原");
  expect(read().chapters[0].body).toBe("初雪");
});
