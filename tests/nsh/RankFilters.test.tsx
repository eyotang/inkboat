import { test, open, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1410, height: 930 };
const rows = [
  {
    id: "1",
    title: "雾港",
    author: "顾言",
    category: "末世",
    primary: "科幻",
    value: "150",
  },
  {
    id: "2",
    title: "长街",
    author: "林白",
    category: "都市生活",
    primary: "都市",
    value: "120",
  },
  {
    id: "3",
    title: "灯塔",
    author: "许溪",
    category: "异术超能",
    primary: "都市",
    value: "90",
  },
];
const history = JSON.stringify([
  { day: "2025-03-11", rows },
  { day: "2025-03-07", rows: [rows[1], rows[0], rows[2]] },
]);
const storage = {
  "qa/rank-qidian-qd23-0.json": history,
  "qa/rank-1-0-0.json": history,
};
test("起点按分类和已提交关键词筛选，日期切换保留条件，导出原始名次", async () => {
  const a = await open("./RankProbe.tsx", { ...opts, storage });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("起点中文网");
  await a.waitFor("共 3 本作品");
  await a.press("都市");
  await a.waitFor("共 2 本作品");
  await a.type("id:rankSearch", "  长街 林白  ");
  await a.waitFor("共 2 本作品");
  await a.keyboard.press("enter");
  await a.waitFor("共 1 本作品");
  await a.waitFor("长街");
  await a.press("汇总 CSV");
  await a.wait(100);
  expect(a.storage().csv.includes("2,长街,林白,都市,,120,-1,")).toBe(true);
  await a.press("2025-03-07");
  await a.waitFor("共 1 本作品");
  await a.press("清空搜索");
  await a.waitFor("共 2 本作品");
  await a.press("设为首页风向");
  await a.waitFor("取消首页风向");
  expect(
    JSON.parse(a.storage()["ranks.settings.v1"]).homePreference.categoryCode,
  ).toBe("chanId4");
  await a.press("玄幻");
  await a.waitFor("没有匹配作品");
  await a.waitFor("设为首页风向");
  await a.press("七猫中文网");
  await a.waitFor("共 3 本作品");
  await a.press("都市");
  await a.waitFor("共 2 本作品");
  await a.press("设为首页风向");
  await a.waitFor("取消首页风向");
  expect(
    JSON.parse(a.storage()["ranks.settings.v1"]).homePreference.categoryCode,
  ).toBe("a-203");
  await a.press("id:rankFeedback");
  await a.waitUntil(() => a.texts().some((t) => t.includes("分类编码：a-203")));
  expect(a.requests().length).toBe(0);
});
test("未提交文字不改变导出及旧查询，空搜索恢复全部，搜索取前五十个码元", async () => {
  const long = "云".repeat(50);
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: {
      ...storage,
      "qa/rank-1-0-0.json": JSON.stringify([
        {
          day: "2025-03-11",
          rows: [...rows, { ...rows[0], id: "4", title: long }],
        },
      ]),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("七猫中文网");
  await a.waitFor("共 4 本作品");
  await a.type("id:rankSearch", long + "额外字符");
  await a.waitFor("共 4 本作品");
  await a.press("搜索榜单");
  await a.waitFor("共 1 本作品");
  await a.type("id:rankSearch", "再输入");
  await a.press("汇总 CSV");
  await a.wait(100);
  expect(a.storage().csv.includes(long)).toBe(true);
  expect(a.storage().csv.includes("雾港")).toBe(false);
  await a.press("清空搜索");
  await a.waitFor("共 4 本作品");
  await a.type("id:rankSearch", "异术超能");
  await a.press("搜索榜单");
  await a.waitFor("没有匹配作品");
});
test("缓存为空时男频仍有完整分类，切到女频只有全部", async () => {
  const a = await open("./RankProbe.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("起点中文网");
  await a.waitFor("诸天无限");
  await a.press("女频");
  await a.waitFor("暂无分类（请先抓取总榜以生成分类）");
  expect(a.shows("诸天无限")).toBe(false);
  expect(a.requests().length).toBe(0);
});
