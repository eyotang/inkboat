import { open, expect, test } from "nsh/test";
import { fanqieOptions } from "../../src/core/fanqie";
const time = new Date(2026, 0, 5, 12).getTime();
const options = {
  width: 1216,
  height: 840,
  platform: "macos" as const,
  clock: { time },
};
const key = (code: string) => "qa/rank-fanqie-" + code + ".json";
const url = "https://fanqienovel.com/rank/";
const item = (id: string, value: string, category = "都市高武") => ({
  id,
  title: "书" + id,
  author: "林",
  value,
  category,
});
const html = (id: string) =>
  '<ul class="muye-rank-book-list"><li class="rank-book-item"><p class="title"><a href="/page/' +
  id +
  '">海风' +
  id +
  '</a></p><p class="book-item-count">2万人在读</p></li></ul>';
const cached = {
  [key("1_2_1014")]: JSON.stringify([
    { day: "2026-01-04", rows: [item("1", "2万"), item("2", "5万")] },
  ]),
  [key("1_2_257")]: JSON.stringify([
    {
      day: "2026-01-03",
      rows: [item("1", "8万", "玄幻脑洞"), item("3", "4万", "玄幻脑洞")],
    },
  ]),
  [key("0_2_1139")]: JSON.stringify([
    { day: "2026-01-04", rows: [item("4", "9万", "古风世情")] },
  ]),
};
test("默认全部离线合并，各分类最新与指定日期隔离，筛选导出保留全局名次", async () => {
  const a = await open("./RankProbe.tsx", { ...options, storage: cached });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 3 本作品");
  await a.press("汇总 CSV");
  await a.wait(200);
  const csv = a.storage().csv;
  expect(
    csv.indexOf("书2") < csv.indexOf("书3") &&
      csv.indexOf("书3") < csv.indexOf("书1"),
  ).toBe(true);
  expect(csv.includes("8万")).toBe(false);
  await a.press("对比 2026-01-03");
  await a.press("汇总 CSV");
  await a.wait(150);
  expect(a.storage().csv.includes(",0,")).toBe(true);
  await a.press("2026-01-04");
  await a.waitFor("共 2 本作品");
  expect(a.shows("书3")).toBe(false);
  await a.press("各分类最新");
  await a.type("id:rankSearch", "书1");
  await a.press("搜索榜单");
  await a.waitFor("共 1 本作品");
  await a.press("汇总 CSV");
  await a.wait(200);
  expect(a.storage().csv.includes('3,书1,')).toBe(true);
  await a.press("女频");
  await a.waitFor("书4");
  await a.press("新书榜");
  await a.waitFor("暂无榜单数据");
  expect(a.requests().length).toBe(0);
});
test("批量确认前和取消后不访问，停止保留已完成分类，迟到数据不串榜", async () => {
  const a = await open("./RankProbe.tsx", {
    ...options,
    network: { ["GET " + url + "*"]: { body: html("123"), delay: 600 } },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("抓取全部分类");
  await a.waitFor("确认抓取全部");
  await a.keyboard.press("escape");
  await a.wait(350);
  expect(a.shows("确认抓取全部")).toBe(false);
  expect(a.requests().length).toBe(0);
  await a.press("抓取全部分类");
  await a.press("确认抓取全部");
  await a.waitFor("正在抓取 1/19 · 都市高武");
  await a.press("停止读取");
  await a.wait(2400);
  await a.waitFor("海风123");
  expect(a.requests().length).toBe(1);
  expect(a.storage()[key("1_2_1014")].includes("海风123")).toBe(true);
  await a.press("女频");
  await a.press("抓取全部分类");
  await a.press("确认抓取全部");
  await a.waitFor("正在抓取 1/18 · 古风世情");
  await a.press("女频衍生");
  await a.wait(2400);
  expect(a.storage()[key("0_2_1139")] === undefined).toBe(true);
  expect(a.requests().length).toBe(2);
});
test("女频十八类半小时内缓存复用，失败继续，成功快照按分类落盘", async () => {
  const storage: Record<string, string> = {};
  fanqieOptions(true, 2)
    .slice(2)
    .forEach(
      (row, index) =>
        (storage[key(row.code)] = JSON.stringify([
          {
            day: "2026-01-05",
            fetchedAt: time - 1000,
            rows: [item("女" + index, "5万", row.category)],
          },
        ])),
    );
  const a = await open("./RankProbe.tsx", {
    ...options,
    storage,
    network: {
      ["GET " + url + "0_2_1139"]: { body: "空页" },
      ["GET " + url + "0_2_8"]: { body: html("99") },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("女频");
  await a.waitFor("共 16 本作品");
  await a.press("抓取全部分类");
  await a.press("确认抓取全部");
  await a.wait(3800);
  await a.waitFor("共 17 本作品");
  expect(
    a
      .texts()
      .some((t) =>
        t.includes("更新 1 个分类，使用已有数据 16 个，失败 1 个（古风世情）"),
      ),
  ).toBe(true);
  expect(a.requests().length).toBe(2);
  expect(a.storage()[key("0_2_8")].includes("海风99")).toBe(true);
  expect(a.storage()[key("0_2_1139")] === undefined).toBe(true);
});

test("全部切换到单分类读本机记录，切榜保留搜索，切换男女频清空搜索", async () => {
  const a = await open("./RankProbe.tsx", { ...options, storage: cached });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 3 本作品");
  await a.type("id:rankSearch", "书1");
  await a.press("搜索榜单");
  await a.press("玄幻脑洞");
  await a.waitFor("共 1 本作品");
  await a.waitFor("8.0万");
  await a.press("新书榜");
  await a.waitFor("番茄新书榜 · 男频 · 全部");
  expect(a.value("id:rankSearch")).toBe("书1");
  await a.press("女频");
  expect(a.value("id:rankSearch")).toBe("");
  await a.press("阅读榜");
  await a.waitFor("书4");
  await a.press("id:rankFeedback");
  await a.waitFor("当前上下文");
  await a.press("复制内容");
  expect(a.clipboard()?.includes("categoryName：全部")).toBe(true);
  expect(a.clipboard()?.includes("分类编码")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("汇总超过五百本仍可分页和筛选，解读仅预览当前结果且不改名次", async () => {
  const storage: Record<string, string> = {};
  for (let n = 0; n < 2; n++) {
    const rows = Array.from({ length: 300 }, (_, i) =>
      item(String(300 * n + i), String(1000 - 300 * n - i)),
    );
    storage[key(n ? "1_2_257" : "1_2_1014")] = JSON.stringify([
      { day: "2026-01-04", rows },
    ]);
  }
  const a = await open("./RankProbe.tsx", { ...options, storage });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 600 本作品");
  await a.press("第 30 组");
  await a.waitFor("书599");
  await a.type("id:rankSearch", "书599");
  await a.press("搜索榜单");
  await a.press("预览汇总解读数据");
  await a.waitFor("确认本机解读");
  const brief = JSON.parse(a.texts().find((s) => s.startsWith('{"榜单"'))!);
  expect(brief.条目.length).toBe(1);
  expect(brief.条目[0].汇总序号).toBe(600);
  await a.press("汇总 CSV");
  await a.wait(200);
  expect(a.storage().csv.includes('600,书599,')).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("自动模式打开汇总不批量联网，异常分类保留原文件，关闭抓取仍可离线看榜", async () => {
  const corrupt = key("1_2_1016");
  const a = await open("./RankProbe.tsx", {
    ...options,
    storage: { ...cached, [corrupt]: "未完成的样本", "ranks.mode.v1": "auto" },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 3 本作品");
  expect(a.texts().some((s) => s.includes("已跳过 1 个分类中的无效记录"))).toBe(
    true,
  );
  await a.press("关闭");
  await a.waitFor("抓取已关闭");
  await a.press("女频");
  await a.waitFor("书4");
  expect(a.storage()[corrupt]).toBe("未完成的样本");
  expect(a.requests().length).toBe(0);
});

test("写作工具初始不请求，切到番茄后可确认和停止全部分类", async () => {
  const a = await open("./RankProbe.tsx", {
    ...options,
    storage: cached,
    network: { ["GET " + url + "*"]: { body: html("231"), delay: 400 } },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.waitFor("读取男频");
  await a.press("番茄小说网");
  await a.waitFor("共 3 本作品");
  await a.press("抓取全部分类");
  await a.waitFor("确认抓取全部");
  expect(a.requests().length).toBe(0);
  await a.press("确认抓取全部");
  await a.waitFor("正在抓取 1/19 · 都市高武");
  await a.press("停止读取");
  await a.wait(2000);
  expect(a.requests().length).toBe(1);
  expect(a.storage()[key("1_2_1014")].includes("海风231")).toBe(true);
});
