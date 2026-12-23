import { test, open, expect } from "nsh/test";

const options = { width: 1216, height: 780, platform: "macos" as const };
test("空榜保留表头和统计，展开分析及切换窄窗均不联网", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("榜单风向");
  await app.waitFor("番茄阅读榜 · 男频 · 全部");
  await app.waitFor("共 0 本作品");
  await app.waitFor("排名");
  await app.waitFor("暂无榜单数据");
  await app.press("数据分析");
  await app.waitFor("暂无分类数据");
  await app.setViewport(500, 475);
  await app.waitFor("暂无对比对象");
  await app.press("收起分析");
  expect(app.shows("暂无分类数据")).toBe(false);
  expect(app.requests().length).toBe(0);
});

test("先看首页番茄榜再进入写作工具仍可直接读取七猫", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("榜单风向");
  await app.waitFor("番茄阅读榜 · 男频 · 全部");
  await app.press("返回首页");
  await app.press("继续写作");
  await app.press("工具");
  await app.waitFor("读取男频");
  await app.waitFor("读取女频");
  expect(app.requests().length).toBe(0);
});

test("榜单详情与筛选保留原名次，切换分类取消预览，解读不附带简介和作者", async () => {
  const app = await open("../../App.tsx", {
    ...options,
    network: {
      "GET https://www.qimao.com/*": {
        body: {
          data: {
            table_data: [
              {
                book_id: "1",
                title: "甲书",
                author: "北方",
                category1_name: "历史",
                category2_name: "汉末",
                number: 10,
              },
              {
                book_id: "2",
                title: "乙书",
                author: "南方",
                category1_name: "幻想",
                category2_name: "仙侠",
                number: 5,
                unit: "万",
                intro: "专用测试简介",
                latest_chapter_title: "潮声",
                is_over: 1,
                update_time: "今天",
              },
            ],
          },
        },
      },
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "两类均衡" },
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("榜单风向");
  await app.press("七猫中文网");
  expect(app.requests().length).toBe(0);
  await app.press("读取女频");
  await app.waitFor("共 2 本作品");
  await app.press("预览本页解读数据");
  await app.waitFor("暂无分类（请先抓取总榜以生成分类）");
  await app.type("id:rankSearch","乙书");
  await app.press("搜索榜单");
  expect(app.shows("确认本机解读")).toBe(false);
  await app.waitFor("共 1 本作品");
  await app.setViewport(500, 475);
  await app.press("id:rankSummary-2");
  await app.waitFor("《乙书》 · 南方 · 已完结");
  await app.waitFor("专用测试简介");
  await app.press("对比");
  await app.waitFor("第 2 名 · 乙书 · 南方 · 仙侠");
  await app.press("清空搜索");
  await app.type("id:rankSearch", "北方");
  await app.press("搜索榜单");
  await app.waitFor("甲书");
  await app.press("清空搜索");
  await app.press("数据分析");
  await app.waitFor("分类占比");
  await app.press("预览本页解读数据");
  await app.type("id:rankModel", "fixture");
  await app.press("确认本机解读");
  await app.waitFor("两类均衡");
  expect(app.requests().length).toBe(2);
  const body = app.requests()[1].body!;
  expect(body.includes("甲书") && body.includes("乙书")).toBe(true);
  expect(/南方|测试简介|潮声|北方/.test(body)).toBe(false);
});
test("本机历史选择统计和对比日期，不联网、不写入缓存", async () => {
  const rows = ["1", "2"].map((id, i) => ({
    id,
    title: "书" + id,
    category: "历史",
    author: "作家" + id,
    value: 1 + i + "万",
  }));
  const key = "qa/rank-1-0-0.json";
  const raw = JSON.stringify([
    { day: "2026-01-01", rows },
    { day: "2026-01-02", rows: [rows[1], rows[0]] },
    { day: "2026-01-03", rows: [{ ...rows[0], value: "2.5万" }, rows[1]] },
  ]);
  const app = await open("./RankProbe.tsx", {
    ...options,
    clock: { time: new Date("2026-01-03T12:00:00") },
    storage: { [key]: raw },
  });
  await app.waitFor("尚未写入");
  await app.press("榜单风向");
  await app.press("七猫中文网");
  await app.press("本机历史");
  await app.press("男频大热榜");
  await app.waitFor("↑1");
  await app.type("id:rankSearch", "书1");
  await app.press("搜索榜单");
  await app.press("id:rankSummary-1");
  await app.waitFor("上次名次 · 2　热度变化 · 15000");
  await app.press("对比 2026-01-01");
  expect(app.shows("↑1")).toBe(false);
  await app.press("数据分析");
  await app.waitFor("标签风向");
  await app.waitFor("id:tagPlot");
  await app.waitFor("历史 · 共 6 次");
  await app.press("2026-01-02");
  await app.waitFor("2026-01-02 / 2026-01-01");
  await app.waitFor("历史 · 共 6 次");
  expect(app.requests().length).toBe(0);
  expect(app.storage()[key]).toBe(raw);
});
