import { test, open, expect } from "nsh/test";
const options = { width: 1216, height: 780, platform: "macos" as const };
const key = "ai.invocations.v1";

test("调用记录保存成功与失败，独立筛选且不另存正文或原始回答", async () => {
  let n = 0;
  const app = await open("../../App.tsx", {
    ...options,
    network: {
      "POST http://127.0.0.1:11434/api/generate": () =>
        ++n === 1
          ? { body: { error: "私有错误", done: false } }
          : {
              body: {
                response: "私有答复",
                done: true,
                prompt_eval_count: 9,
                eval_count: 4,
              },
            },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "正文隐私");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.type("id:modelDraft", "私有提示");
  await app.press("自定义");
  await app.waitUntil(
    () => JSON.parse(app.storage()[key] ?? "[]")[0]?.status === "失败",
  );
  await app.press("自定义");
  await app.waitFor("私有答复");
  await app.waitFor("已保存");
  const raw = app.storage()[key];
  expect(raw.includes("私有")).toBe(false);
  expect(raw.includes("正文隐私")).toBe(false);
  expect(
    JSON.parse(raw)
      .map((r: { status: string }) => r.status)
      .join(","),
  ).toBe("成功,失败");
  await app.press("返回正文");
  await app.press("退出");
  await app.press("退出书籍");
  await app.waitFor("id:worksScroll");
  await app.press("首页");
  await app.waitFor("我的书架");
  await app.press("设置");
  await app.press("AI 调用记录");
  await app.type("id:recordQuery", "私有答复");
  await app.waitFor("输入 9 / 输出 4");
  expect(app.shows("id:recordRow-1")).toBe(false);
  await app.press("id:recordRow-0");
  await app.waitFor("id:recordDetail");
  await app.press("id:record-copy-输入");
  expect(app.clipboard()).toBe("私有提示");
  await app.press("id:record-copy-输出");
  expect(app.clipboard()).toBe("私有答复");
  expect(app.shows("私有错误")).toBe(false);
  expect(app.storage()[key]).toBe(raw);
  expect(app.requests().length).toBe(2);
  const cold = await open("../../App.tsx", { ...options, storage: app.storage() });
  await cold.waitFor("已保存");
  await cold.press("设置");
  await cold.press("AI 调用记录");
  await cold.waitFor("输入 9 / 输出 4");
  await cold.press("生图 AI");
  await cold.waitFor("暂无调用记录");
  await cold.press("文字 AI");
  await cold.press("失败");
  await cold.waitFor("输入 0 / 输出 0");
  await cold.press("查看详情");
  await cold.waitFor("文字 AI · 作品 #1 · 自定义");
  expect(cold.shows("id:record-copy-输入")).toBe(false);
  expect(cold.texts().some((text) => text.includes("私有"))).toBe(false);
  await cold.press("作品生成历史");
  await cold.waitFor("输入 9 / 输出 4");
  await cold.press("id:recordRow-0");
  await cold.waitFor("私有答复");
  expect(cold.enabled("id:record-copy-输出")).toBe(true);
  expect(cold.requests().length).toBe(0);
});

test("损坏的本机调用记录不会阻塞书库或被覆盖", async () => {
  const app = await open("../../App.tsx", {
    ...options,
    storage: { [key]: "unreadable" },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { response: "合成输出用于估算", done: true },
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("设置");
  await app.press("AI 调用记录");
  await app.waitFor("旧调用记录读取失败，已保留原记录。本次仅在窗口中显示。");
  await app.press("关闭");
  await app.press("继续写作");
  await app.type("id:draft", "照常写作");
  await app.waitFor("已保存");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.type("id:modelDraft", "输入用量由字数估算");
  await app.press("自定义");
  await app.waitFor("合成输出用于估算");
  await app.waitFor("已保存");
  await app.press("返回正文");
  await app.press("退出");
  await app.press("退出书籍");
  await app.waitFor("id:worksScroll");
  await app.press("首页");
  await app.waitFor("我的书架");
  await app.press("设置");
  await app.press("AI 调用记录");
  await app.waitFor("Token 用量（含估算）");
  await app.press("id:recordRow-0");
  await app.waitFor("输入 5 / 输出 5 · 按字数估算");
  expect(app.requests().length).toBe(1);
  expect(app.storage()[key]).toBe("unreadable");
});

async function records(count = 26) {
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  const calls = Array.from({ length: count }, (_, i) => ({
    book: i % 2 === 0 ? "潮生" : "旧港",
    bookId: 1 + (i % 2),
    task: i === 5 ? "设定" : "润色",
    model: "Ink-" + (100 + i),
    start: start.getTime() - i * 86400000,
    duration: i === 0 ? 1200 : 989,
    status: i === 13 ? "已取消" : "成功",
    inputTokens: 2,
    outputTokens: 3,
    image: false,
  }));
  const a = await open("../../App.tsx", {
    ...options,
    width: 1512,
    height: 875,
    storage: { [key]: JSON.stringify(calls) },
  });
  await a.waitFor("尚未写入");
  await a.press("设置");
  await a.press("AI 调用记录");
  await a.waitFor("id:recordTable");
  return a;
}

test("筛选汇总涵盖全页，翻页和刷新收起详情，页容量能恢复，单书与功能筛选联动", async () => {
  const a = await records();
  await a.waitFor("输入 52 / 输出 78");
  expect(a.shows("id:recordRow-9")).toBe(true);
  expect(a.shows("id:recordRow-10")).toBe(false);
  await a.press("id:recordRow-0");
  await a.waitFor("id:recordDetail");
  await a.press("下一页");
  await a.waitFor("Ink-110");
  expect(a.shows("id:recordDetail")).toBe(false);
  expect(a.shows("输入 52 / 输出 78")).toBe(true);
  await a.press("id:recordRow-0");
  await a.press("刷新");
  await a.waitFor("Ink-100");
  expect(a.shows("id:recordDetail")).toBe(false);
  await a.press("id:recordSize");
  await a.press("30 条/页");
  await a.waitFor("id:recordRow-25");
  await a.press("id:recordSize");
  await a.press("10 条/页");
  await a.waitFor("下一页");
  await a.press("id:record-已取消");
  await a.waitFor("Ink-113");
  await a.press("id:record-全部状态");
  await a.press("仅本书");
  await a.waitFor("输入 26 / 输出 39");
  await a.press("id:recordScene");
  await a.type("id:recordSceneSearch", "设定");
  await a.press("设定");
  await a.waitFor("暂无 AI 记录");
  await a.press("显示全部作品");
  await a.waitFor("Ink-105");
  await a.press("清除功能");
  await a.waitFor("输入 52 / 输出 78");
  await a.type("id:recordQuery", "ink-111");
  await a.waitFor("Ink-111");
  await a.press("id:recordClearQuery");
  await a.waitFor("输入 52 / 输出 78");
  expect(a.requests().length).toBe(0);
});

test("日历筛选首尾均包含当天，可清除、近七日快速筛选，深色窄窗点行可看全部信息", async () => {
  const a = await records();
  await a.press("id:recordStart");
  await a.press("近 7 天");
  await a.waitFor("输入 14 / 输出 21");
  await a.press("清除开始日期");
  await a.waitFor("输入 52 / 输出 78");
  await a.press("清除结束日期");
  await a.press("id:recordStart");
  await a.keyboard.press("enter");
  await a.waitFor("输入 2 / 输出 3");
  await a.setViewport(580, 695);
  await a.setColorScheme("dark");
  await a.waitFor("id:recordRow-0");
  await a.press("id:recordRow-0");
  const text = a.texts().join("|");
  expect(text.includes("Ink-100")).toBe(true);
  expect(text.includes("1.2s")).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("调用记录空态在原版视口保留统计卡、筛选和表格尺寸，窄屏重新排列", async () => {
  const app = await records(0);
  await app.waitFor("暂无 AI 记录");
  for (const [selector, x, y, width, height] of [
    ["record-total-0", 337, 164, 255, 74],
    ["record-total-3", 1137, 164, 255, 74],
    ["recordFilters", 337, 251, 1055, 104],
    ["recordRefresh", 1289, 311, 90, 32],
    ["recordTable", 337, 370, 1055, 362],
  ] as const) {
    const node = app.layout("id:" + selector)!;
    expect(node.clipped).toBe(false);
    expect(Math.abs(node.x - x) <= 2).toBe(true);
    expect(Math.abs(node.y - y) <= 2).toBe(true);
    expect(Math.abs(node.width - width) <= 2).toBe(true);
    expect(Math.abs(node.height - height) <= 2).toBe(true);
  }
  await app.setViewport(530, 650);
  const first = app.layout("id:record-total-0")!;
  const last = app.layout("id:record-total-3")!;
  expect(last.y > first.y).toBe(true);
  expect(first.clipped || last.clipped).toBe(false);
  expect(app.requests().length).toBe(0);
});
