import { open, expect, test } from "nsh/test";
const opts = {
  platform: "macos" as const,
  width: 1372,
  height: 900,
  clock: { time: new Date("2026-05-01T12:00:00") },
};
const key = "ranks.settings.v1";
const url = "https://fanqienovel.com/rank/";
const file = (code: string) => "qa/rank-fanqie-1_2_" + code + ".json";
const item = {
  title: "旧榜",
  author: "叶",
  category: "都市高武",
  value: "2万",
  id: "11",
};
const sample = (day: string) => ({ day, rows: [item] });
const body =
  '<ul class="muye-rank-book-list"><li class="rank-book-item"><p class="title"><a href="/page/9">风来</a></p><p class="book-item-count">2万人在读</p></li></ul>';
test("自动模式仅在进入榜单后按最近六个有效来源补抓，复用今日，单源失败继续，当日重开不重复", async () => {
  const seen = [999, 1, 2, 2, 3, 4, 5, 6, 7];
  const storage = {
    [key]: JSON.stringify({ viewedSourceIds: seen }),
    "ranks.mode.v1": "auto",
    [file("1014")]: JSON.stringify([
      sample("2026-05-01"),
      sample("2025-01-01"),
    ]),
    [file("257")]: JSON.stringify([sample("2026-01-01"), sample("2025-12-31")]),
  };
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage,
    network: {
      ["GET " + url + "1_2_1016"]: { body: "空页面" },
      ["GET " + url + "*"]: { body },
    },
  });
  await a.waitFor("尚未写入");
  expect(a.requests().length).toBe(0);
  await a.press("榜单风向");
  await a.waitFor("今日自动抓取 5 个榜单，失败 1 个", { timeout: 20000 });
  expect(
    a
      .requests()
      .map((r) => r.url.split("_").at(-1))
      .join(","),
  ).toBe("257,1016,1141,1140,8");
  const saved = a.storage();
  expect(saved[file("1014")]).toBe(storage[file("1014")]);
  expect(
    JSON.parse(saved[file("257")])
      .map((s: any) => s.day)
      .join(","),
  ).toBe("2026-05-01,2026-01-01");
  expect(JSON.parse(saved[key]).lastAutoDate).toBe("2026-05-01");
  await a.press("都市高武");
  await a.waitFor("旧榜");
  const b = await open("./RankProbe.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("尚未写入");
  await b.press("榜单风向");
  await b.waitFor("今日自动抓取 5 个榜单，失败 1 个");
  expect(b.requests().length).toBe(0);
});
test("首页风向按频道、分类和榜种判断，重开后可取消且保留最近浏览", async () => {
  const a = await open("./RankProbe.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("都市高武");
  await a.press("设为首页风向");
  await a.waitFor("取消首页风向");
  const pinned = JSON.parse(a.storage()[key]).homePreference;
  expect(pinned.sourceId).toBe(1);
  expect(pinned.categoryCode).toBe("1_2_1014");
  await a.press("女频");
  await a.waitFor("设为首页风向");
  await a.press("男频");
  await a.press("都市高武");
  await a.waitFor("取消首页风向");
  await a.press("新书榜");
  await a.press("都市高武");
  await a.waitFor("设为首页风向");
  await a.wait(150);
  const b = await open("./RankProbe.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("尚未写入");
  await b.press("榜单风向");
  await b.press("都市高武");
  await b.waitFor("取消首页风向");
  await b.press("取消首页风向");
  await b.waitFor("已取消首页风向");
  const saved = JSON.parse(b.storage()[key]);
  expect(saved.homePreference).toBe(null);
  expect(saved.viewedSourceIds.join(",")).toBe("1,31");
  expect(b.requests().length + a.requests().length).toBe(0);
});
test("最近浏览上限十二，空列表自动模式不联网", async () => {
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: { "ranks.mode.v1": "auto" },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("暂无常看榜单，浏览一次后自动纳入");
  for (const title of [
    "都市高武",
    "玄幻脑洞",
    "男频衍生",
    "西方奇幻",
    "东方仙侠",
    "科幻末世",
    "都市日常",
    "都市修真",
    "历史古代",
    "战神赘婿",
    "都市种田",
    "传统玄幻",
    "历史脑洞",
    "都市种田",
  ])
    await a.press(title);
  await a.wait(100);
  expect(JSON.parse(a.storage()[key]).viewedSourceIds.join(",")).toBe(
    "11,13,12,10,9,8,7,6,5,4,3,2",
  );
  expect(a.requests().length).toBe(0);
});
test("跨午夜按抓取完成日保存，下一次手动抓取命中半小时缓存", async () => {
  const a = await open("./RankProbe.tsx", {
    ...opts,
    clock: { time: new Date("2026-04-30T23:59:58") },
    network: { ["GET " + url + "*"]: { body, delay: 3200 } },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("都市高武");
  await a.press("读取当前分类榜单");
  await a.waitFor("风来");
  await a.press("读取当前分类榜单");
  await a.waitFor("半小时内已抓取过，展示当前数据");
  expect(JSON.parse(a.storage()[file("1014")])[0].day).toBe("2026-05-01");
  expect(a.requests().length).toBe(1);
});
