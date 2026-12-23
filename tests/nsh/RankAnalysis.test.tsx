import { open, expect, test } from "nsh/test";
const row = (id: string, category = "都市高武") => ({
  id,
  category,
  title: "作品" + id,
  value: "5万",
  author: "林舟",
});
const recent = "2026-01-05",
  past = "2025-12-20";
const data = {
  "qa/rank-fanqie-1_2_1014.json": JSON.stringify([
    { day: recent, rows: [row("1"), row("2")] },
    { day: past, rows: [row("2"), row("1")] },
  ]),
  "qa/rank-fanqie-1_2_257.json": JSON.stringify([
    { day: recent, rows: [row("2", "玄幻脑洞"), row("3", "玄幻脑洞")] },
    { day: "2025-12-25", rows: [row("2", "玄幻脑洞")] },
  ]),
  "qa/rank-fanqie-0_2_1139.json": JSON.stringify([
    { day: recent, rows: [row("4", "古风世情")] },
  ]),
};
async function start() {
  const a = await open("./RankProbe.tsx", {
    width: 1380,
    height: 920,
    platform: "macos",
    storage: data,
    clock: { time: new Date("2026-01-05T12:00:00") },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 3 本作品");
  return a;
}
test("单分类分析读取同频道全部分类，时间窗口按今天计算，不随表格筛选和历史日期变化", async () => {
  const a = await start();
  await a.press("都市高武");
  await a.waitFor("共 2 本作品");
  await a.type("id:rankSearch", "作品1");
  await a.press("搜索榜单");
  await a.waitFor("共 1 本作品");
  await a.press("数据分析");
  await a.waitFor("玄幻脑洞 · 共 2 次");
  await a.waitFor("都市高武 · 共 1 次");
  await a.press("15天");
  await a.waitFor("玄幻脑洞 · 共 3 次");
  await a.press("30天");
  await a.waitFor("都市高武 · 共 3 次");
  await a.press(past);
  await a.waitFor("2025-12-20 / 上期");
  await a.waitFor("玄幻脑洞 · 共 3 次");
  await a.press("id:rankAnalysisRefresh");
  await a.waitFor("都市高武 · 共 3 次");
  await a.press("女频");
  await a.waitFor("古风世情 · 共 1 次");
  expect(a.shows("都市高武 · 共 3 次")).toBe(false);
  expect(a.requests().length).toBe(0);
  for (const [k, v] of Object.entries(data)) expect(a.storage()[k]).toBe(v);
});
test("对比曲线按需生成，删书、清空及切榜不会遗留旧曲线", async () => {
  const a = await start();
  await a.press("id:rankCompare-1");
  await a.press("id:rankCompare-2");
  await a.press("数据分析");
  await a.waitFor("id:tagPlot");
  await a.waitFor("默认分类：都市高武");
  await a.waitFor("暂无竞品趋势");
  await a.press("开始对比");
  await a.waitFor("id:bookPlot");
  await a.press("id:bookLegend0");
  await a.press("作品1 ×");
  await a.waitFor("暂无竞品趋势");
  expect(a.shows("id:bookPlot")).toBe(false);
  await a.press("开始对比");
  await a.waitFor("id:bookPlot");
  await a.press("清空");
  await a.waitFor("暂无对比对象");
  await a.press("id:rankCompare-3");
  await a.press("开始对比");
  await a.waitFor("id:bookPlot");
  await a.press("新书榜");
  await a.waitFor("暂无标签趋势");
  expect(a.shows("id:bookPlot")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("起点切到七猫，按二级分类统计，缺少时回退一级，跨平台同书号不合并", async () => {
  const qi = "qa/rank-qidian-qd23-0.json",
    qm = "qa/rank-1-0-0.json";
  const a = await open("./RankProbe.tsx", {
    width: 1330,
    height: 900,
    platform: "macos",
    clock: { time: new Date("2026-01-05T12:00:00") },
    storage: {
      [qi]: JSON.stringify([
        {
          day: recent,
          rows: [
            { ...row("1", "东方玄幻"), primary: "玄幻" },
            { ...row("2", "东方玄幻"), primary: "玄幻" },
            row("3", "科幻"),
          ],
        },
      ]),
      [qm]: JSON.stringify([
        { day: recent, rows: [{ ...row("1", "商业大亨"), primary: "都市" }] },
      ]),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("起点中文网");
  await a.press("本机历史");
  await a.waitFor("共 3 本作品");
  await a.press("数据分析");
  await a.waitFor("东方玄幻 · 共 2 次");
  await a.waitFor("科幻 · 共 1 次");
  expect(a.shows("玄幻 · 共 2 次")).toBe(false);
  await a.press("七猫中文网");
  await a.press("本机历史");
  await a.press("男频大热榜");
  await a.waitFor("商业大亨 · 共 1 次");
  expect(a.shows("东方玄幻 · 共 2 次")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("跨分类与日期保留竞品，切换天数重新绘制，换频道清空", async () => {
  const a = await start();
  await a.press("都市高武");
  await a.waitFor("共 2 本作品");
  await a.press("id:rankCompare-1");
  await a.press("id:rankCompare-1");
  await a.waitFor("已在对比列表");
  await a.press("玄幻脑洞");
  await a.waitFor("未在当前榜单 · 作品1 · 林舟 · 都市高武");
  await a.press("id:rankCompare-3");
  await a.press("数据分析");
  await a.waitFor("作品1 ×");
  await a.waitFor("暂无竞品趋势");
  await a.press("15天");
  await a.waitFor("id:bookPlot");
  await a.press("2025-12-25");
  await a.waitFor("暂无竞品趋势");
  await a.waitFor("作品3 ×");
  await a.press("开始对比");
  await a.waitFor("id:bookPlot");
  await a.press("新书榜");
  await a.waitFor("暂无竞品趋势");
  await a.waitFor("作品1 ×");
  await a.press("女频");
  await a.waitFor("暂无对比对象");
  expect(a.requests().length).toBe(0);
});
test("缺少书号、重复添加与第六本不会更改已选作品", async () => {
  const a = await open("./RankProbe.tsx", {
    width: 1380,
    height: 920,
    platform: "macos",
    storage: {
      "qa/rank-fanqie-1_2_1014.json": JSON.stringify([
        {
          day: recent,
          rows: [
            ...Array.from({ length: 6 }, (_, i) => row(String(i + 1))),
            { ...row("7"), missingBookId: true },
          ],
        },
      ]),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 7 本作品");
  await a.press("id:rankCompare-7");
  await a.waitFor("该作品缺少ID，无法加入对比");
  for (let i = 1; i <= 6; i++) await a.press("id:rankCompare-" + i);
  await a.waitFor("最多选择5本作品");
  await a.press("id:rankCompare-1");
  await a.waitFor("已在对比列表");
  await a.press("数据分析");
  await a.waitFor("作品5 ×");
  expect(a.shows("作品6 ×")).toBe(false);
  await a.press("作品2 ×");
  await a.press("id:rankCompare-6");
  await a.waitFor("作品6 ×");
  await a.press("清空");
  await a.waitFor("暂无对比对象");
});
