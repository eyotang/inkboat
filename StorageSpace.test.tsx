import { open, test, expect } from "nsh/test";

test("存储空间 · 目录不可用时取消旧清单，键值估算仍可读", async () => {
  const a = await open("./StorageSpaceProbe.tsx", {
    platform: "macos",
    width: 500,
    height: 520,
  });
  await a.waitFor("5 个文件 · 5.76 KB");
  await a.press("查看榜单缓存");
  await a.waitFor("确认清理榜单缓存");
  await a.press("模拟目录不可读");
  await a.press("刷新统计");
  await a.waitFor("应用数据目录暂不可用，请稍后刷新");
  await a.waitFor("本地键值存储 · 1 项 · 估算 14 B，单独列示");
  await a.press("查看榜单缓存");
  await a.waitFor("缓存目录不可用");
  expect(a.shows("确认清理榜单缓存")).toBe(false);
  await a.waitFor("已移除 0 份");
});

test("存储空间 · 仅统计，预览后取消，切走面板不保留确认", async () => {
  const a = await open("./StorageSpaceProbe.tsx", {
    width: 370,
    height: 410,
    platform: "macos",
  });
  await a.waitFor("5 个文件 · 5.76 KB");
  await a.waitFor("本地键值存储 · 1 项 · 估算 14 B，单独列示");
  await a.press("查看榜单缓存");
  await a.waitFor("榜单缓存 2 份 · 1536 字节，清理后无法对比上次名次");
  await a.waitFor("男频 · 大热榜 · 第 1 页");
  await a.waitFor("女频 · 新书榜 · 跨日历史");
  await a.press("取消清理");
  await a.waitFor("已移除 0 份");
  expect(a.shows("确认清理榜单缓存")).toBe(false);
  await a.press("查看榜单缓存");
  await a.press("前往保存与备份");
  await a.press("返回统计");
  await a.waitFor("5 个文件 · 5.76 KB");
  expect(a.shows("确认清理榜单缓存")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("存储空间 · 变化的样本保留，确认后重算字节并排除备份、作品和无效文件名", async () => {
  const a = await open("./StorageSpaceProbe.tsx", {
    width: 740,
    height: 860,
    platform: "macos",
  });
  await a.waitFor("5 个文件 · 5.76 KB");
  await a.press("查看榜单缓存");
  await a.press("确认清理榜单缓存");
  await a.waitFor("清理 1 份，变化或失败 1 份");
  await a.waitFor("已释放 1.00 KB");
  await a.waitFor("未清理的文件");
  await a.waitFor("女频 · 新书榜 · 跨日历史");
  await a.waitFor("模拟删除 rank-1-0-1.json");
  await a.waitFor("4 个文件 · 4.76 KB");
  await a.waitFor("已移除 1 份");
  await a.press("刷新统计");
  await a.waitFor("4 个文件 · 4.76 KB");
  expect(a.shows("确认清理榜单缓存")).toBe(false);
  expect(a.requests().length).toBe(0);
});
