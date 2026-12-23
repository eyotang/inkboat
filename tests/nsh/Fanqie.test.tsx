import { open, test, expect } from "nsh/test";
const opts = {
  platform: "macos" as const,
  width: 1216,
  height: 810,
  clock: {time:new Date("2025-03-01T12:00:00")},
};
const path = "https://fanqienovel.com/rank/";
const key = "qa/rank-fanqie-0_1_1139.json";
const item = (id: number, title: string) =>
  '<li class="rank-book-item"><p class="title"><a href="/page/' +
  id +
  '">' +
  title +
  '</a></p><p class="author"><a><span>合成作者</span></a></p><div class="desc">简介片段</div><p class="book-item-count">1.3万人在读</p></li>';
const body =
  '<ul class="muye-rank-book-list">' +
  item(1, "风岸") +
  item(2, "回声") +
  "</ul>";
const history = JSON.stringify([
  {
    day: "2025-01-01",
    rows: [
      {
        id: "2",
        title: "回声",
        author: "合成作者",
        category: "古风世情",
        value: "1万",
      },
    ],
  },
]);
async function female(a: Awaited<ReturnType<typeof open>>) {
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("番茄小说网");
  await a.press("女频");
  await a.press("新书榜");
  await a.waitFor("番茄新书榜 · 女频 · 全部");
  await a.press("古风世情");
  await a.waitFor("番茄新书榜 · 女频 · 古风世情");
}
test("榜单风向选择番茄分类后才读取公开首屏，预览与七猫隔离", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    network: { ["GET " + path + "0_1_1139"]: { body } },
  });
  await female(a);
  expect(a.requests().length).toBe(0);
  await a.press("读取当前分类榜单");
  await a.waitFor("共 2 本作品");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].url).toBe(path + "0_1_1139");
  await a.setViewport(530, 490);
  await a.type("id:rankSearch", "回声");
  await a.press("搜索榜单");
  await a.press("id:rankSummary-2");
  await a.waitFor("《回声》 · 合成作者 · 状态未知");
  await a.waitFor("简介片段");
  await a.press("对比");
  await a.waitFor("第 2 名 · 回声 · 合成作者 · 古风世情");
  await a.press("预览本页解读数据");
  await a.waitFor("确认本机解读");
  await a.press("七猫中文网");
  expect(a.shows("确认本机解读")).toBe(false);
  expect(a.shows("风岸")).toBe(false);
  expect(a.requests().length).toBe(1);
});
test("分类历史、排行变化、CSV 与未识别新页面的失败保护", async () => {
  let calls = 0;
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: { [key]: history },
    network: {
      ["GET " + path + "0_1_1139"]: () => ({
        body: calls++ ? "<html>空页</html>" : body,
      }),
    },
  });
  await female(a);
  await a.press("本机历史");
  await a.waitFor("共 1 本作品");
  expect(a.requests().length).toBe(0);
  await a.press("读取当前分类榜单");
  await a.waitFor("对比 2025-01-01");
  await a.press("数据分析");
  await a.waitFor("分类占比");
  await a.press("本页 CSV");
  await a.wait(400);
  expect(a.storage().csv.includes("古风世情")).toBe(true);
  const good = a.storage()[key];
  expect(JSON.parse(good).length).toBe(2);
  await a.press("读取当前分类榜单");
  await a.waitFor("半小时内已抓取过，展示当前数据");
  expect(a.requests().length).toBe(1);
  expect(a.storage()[key]).toBe(good);
  await a.wait(1800000);
  await a.press("读取当前分类榜单");
  await a.waitFor("番茄读取失败，请检查网络或页面格式。原缓存未改动。");
  expect(a.storage()[key]).toBe(good);
  await a.press("本机历史");
  await a.waitFor("共 2 本作品");
  expect(a.requests().length).toBe(2);
});
test("迟到的番茄响应不写入已切换的分类", async () => {
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: { [key]: history },
    network: { ["GET " + path + "0_1_1139"]: { body, delay: 1400 } },
  });
  await female(a);
  await a.press("读取当前分类榜单");
  await a.press("职场婚恋");
  await a.wait(1800);
  await a.waitFor("番茄新书榜 · 女频 · 职场婚恋");
  expect(a.shows("风岸")).toBe(false);
  expect(a.storage()[key]).toBe(history);
  expect(a.requests().length).toBe(1);
});
