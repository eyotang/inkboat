import { test, open, expect } from "nsh/test";
const opts = {
  width: 1216,
  height: 810,
  platform: "macos" as const,
  clock: {time:new Date("2025-03-01T12:00:00")},
};
const key = "qa/rank-qidian-qd85-0.json";
const url = "https://www.qdmm.com/rank/yuepiao/";
const fixture = (id: number) =>
  `<li><div class="book-mid-info"><h2><a href="/book/${id}/">潮汐${id}</a></h2><p class="author"><a>笔名${id}</a><a>古言</a><a>古典架空</a><span>连载中</span></p><p class="intro">本地合成简介</p></div><div class="book-right-info"><p class="total"><span>${id * 100}</span>月票</p></div></li>`;
const html = (ids: number[]) =>
  '<div id="rank-view-list"><div class="book-img-text"><ul>' +
  ids.map(fixture).join("") +
  "</ul></div></div>";
const old = JSON.stringify([
  {
    day: "2025-01-01",
    rows: [
      {
        id: "2",
        title: "潮汐2",
        category: "古典架空",
        author: "笔名2",
        value: "130",
      },
    ],
  },
]);
async function female(a: Awaited<ReturnType<typeof open>>) {
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("起点中文网");
  await a.waitFor("新人作者新书榜");
  await a.press("女频");
  expect(a.shows("新人作者新书榜")).toBe(false);
  await a.press("月票榜");
  await a.waitFor("起点月票榜 · 女频");
}
test("起点按榜源读取前五页去重，历史对比月票并导出，无需重新访问网络", async () => {
  let i = 0;
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: { [key]: old },
    network: { ["GET " + url + "*"]: () => ({ body: html([++i, i + 1]) }) },
  });
  await female(a);
  expect(a.requests().length).toBe(0);
  await a.press("读取当前榜前五页并对比历史");
  await a.waitFor("共 6 本作品");
  expect(
    a
      .requests()
      .map((v) => v.url)
      .join(" "),
  ).toBe([url, ...[2, 3, 4, 5].map((n) => url + "page" + n + "/")].join(" "));
  await a.type("id:rankSearch", "笔名2");
  await a.press("搜索榜单");
  await a.press("id:rankSummary-2");
  await a.waitFor("上次名次 · 1　月票变化 · 70");
  await a.press("不对比");
  expect(a.shows("上次名次 · 1　月票变化 · 70")).toBe(false);
  await a.press("对比 2025-01-01");
  await a.waitFor("暂无分类（请先抓取总榜以生成分类）");
  await a.press("汇总 CSV");
  await a.wait(100);
  expect(a.storage().csv.includes("潮汐2")).toBe(true);
  expect(a.storage().csv.includes("潮汐6")).toBe(false);
  await a.press("清空搜索");
  await a.press("汇总 CSV");
  await a.wait(100);
  expect(a.storage().csv.includes("潮汐6")).toBe(true);
  const b = await open("./RankProbe.tsx", { ...opts, storage: a.storage() });
  await female(b);
  await b.press("本机历史");
  await b.waitFor("共 6 本作品");
  await b.waitFor("对比 2025-01-01");
  expect(b.requests().length).toBe(0);
});
test("起点单页翻页与五页汇总隔离，遇验证页不再继续请求或覆盖历史", async () => {
  let n = 0;
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: { [key]: old },
    network: {
      ["GET " + url + "*"]: () => ({ body: ++n === 4 ? "请验证" : html([n]) }),
    },
  });
  await female(a);
  await a.press("返回单页");
  await a.waitFor("潮汐1");
  await a.press("下一页");
  await a.waitFor("潮汐2");
  await a.press("读取当前榜前五页并对比历史");
  await a.waitFor(
    "起点未返回完整公开榜单，可导入已保存的榜单网页。原缓存未改动。",
  );
  expect(a.storage()[key]).toBe(old);
  expect(a.requests().length).toBe(4);
  expect(JSON.parse(a.storage()["qa/rank-qidian-qd85-2.json"])[0].title).toBe(
    "潮汐2",
  );
});
test("关闭抓取可导入本地网页，分页保留绝对名次，更短网页不覆盖已有样本", async () => {
  const a = await open("./RankProbe.tsx", opts);
  await female(a);
  await a.press("关闭");
  await a.waitFor("抓取已关闭");
  const pick = (ids: number[]) =>
    a.onPick(() => [
      { name: "公开榜单.html", data: new TextEncoder().encode(html(ids)) },
    ]);
  pick(Array.from({ length: 21 }, (_, i) => i + 1));
  await a.press("导入榜单网页");
  await a.waitFor("确认导入榜单");
  expect(a.storage()[key] === undefined).toBe(true);
  await a.press("确认导入榜单");
  await a.waitFor("共 21 本作品");
  expect(a.shows("潮汐21")).toBe(false);
  await a.press("后 20 本");
  await a.waitFor("潮汐21");
  await a.press("对比");
  await a.waitFor("第 21 名 · 潮汐21 · 笔名21 · 古典架空");
  const prior = a.storage()[key];
  expect(JSON.parse(prior)[0].origin).toBe("file");
  pick([1]);
  await a.press("导入榜单网页");
  await a.press("确认导入榜单");
  await a.waitFor(
    "本次条目少于今日已有样本，仅供查看。较完整的本机历史已保留。",
  );
  expect(a.storage()[key]).toBe(prior);
  expect(a.requests().length).toBe(0);
});
test("显式自动模式按最近浏览顺序补抓，切换来源不重复抓，关闭后迟到响应不重放", async () => {
  let i = 0;
  const a = await open("./RankProbe.tsx", {
    ...opts,
    network: {
      ["GET " + url + "*"]: () => ({ body: html([++i]) }),
      "GET https://www.qdmm.com/rank/hotsales/*": {
        delay: 1500,
        body: html([123]),
      },
    },
  });
  await female(a);
  await a.press("自动");
  await a.waitFor("共 5 本作品");
  await a.waitFor("正在自动抓取 2/3 个榜单");
  await a.press("畅销榜");
  await a.press("月票榜");
  await a.waitFor("共 5 本作品");
  await a.press("关闭");
  await a.wait(1800);
  expect(a.requests().length).toBe(6);
  expect(a.storage()["qa/rank-qidian-qd84-0.json"] === undefined).toBe(true);
  await a.press("畅销榜");
  await a.waitFor("本机暂无该榜汇总记录");
  expect(a.requests().length).toBe(6);
  expect(a.storage()["ranks.mode.v1"]).toBe("off");
});
test("较长历史通过日期下拉切换统计日和对比日，筛选 CSV 保留原名次", async () => {
  const rows = ["1", "2"].map((id) => ({
    id,
    title: "潮汐" + id,
    author: "笔名" + id,
    category: "古典架空",
    value: "90",
  }));
  const samples = Array.from({ length: 16 }, (_, i) => ({
    day: "2025-02-" + String(i + 1).padStart(2, "0"),
    rows,
  }));
  const a = await open("./RankProbe.tsx", {
    ...opts,
    storage: { [key]: JSON.stringify(samples) },
  });
  await female(a);
  await a.press("本机历史");
  await a.waitFor("共 2 本作品");
  await a.press("id:rankStatDate");
  await a.press("2025-02-13");
  await a.waitFor("起点月票榜 · 女频 · 前五页 · 2025-02-13");
  await a.press("id:rankCompareDate");
  await a.press("2025-02-10");
  await a.press("数据分析");
  await a.waitFor("2025-02-13 / 2025-02-12");
  expect(a.shows("2025-02-10　⌄")).toBe(true);
  await a.type("id:rankSearch", "笔名2");
  await a.press("搜索榜单");
  await a.press("汇总 CSV");
  await a.wait(100);
  expect(a.storage().csv.includes("2,潮汐2,")).toBe(true);
  expect(a.storage().csv.includes("潮汐1")).toBe(false);
  expect(a.requests().length).toBe(0);
});
