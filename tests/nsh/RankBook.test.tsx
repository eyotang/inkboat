import { test, expect, open } from "nsh/test";
const history = (scope: string) =>
  JSON.stringify([
    {
      day: "2026-01-03",
      rows: ["100", "200", "300"].map((id, i) => ({
        id,
        title: scope + id,
        author: "笔名",
        category: "都市高武",
        value: "8万",
        intro: "简介" + id,
        ...(i === 2 ? { missingBookId: true } : {}),
      })),
    },
  ]);
async function start() {
  const a = await open("./RankProbe.tsx", {
    platform: "macos",
    width: 1420,
    height: 920,
    network: {},
    storage: {
      "qa/rank-fanqie-1_2_1014.json": history("番茄"),
      "qa/rank-qidian-qd23-0.json": history("起点"),
      "qa/rank-1-0-0.json": history("七猫"),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("共 3 本作品");
  return a;
}
test("书名与查看复用相同窗口，异书独立，关闭后可重开，展开简介不打开网页", async () => {
  const a = await start(),
    id = "rank-book-fanqienovel.com-100";
  await a.press("id:rankSummary-100");
  await a.waitFor("《番茄100》 · 笔名 · 状态未知");
  expect(a.windowIds().length).toBe(1);
  await a.press("id:rankTitle-100");
  expect(a.windowIds().includes(id)).toBe(true);
  await a.press("id:rankView-100");
  expect(a.windowIds().length).toBe(2);
  await a.setViewport(520, 500);
  await a.press("id:rankView-200");
  expect(a.windowIds().length).toBe(3);
  await a.press("id:rankTitle-100");
  expect(a.window(id).state()?.focused).toBe(true);
  await a.window(id).pressClose();
  expect(a.windowIds().includes(id)).toBe(false);
  await a.press("id:rankView-100");
  expect(a.windowIds().includes(id)).toBe(true);
  expect(a.shows("id:rankTitle-300")).toBe(false);
  await a.press("id:rankView-300");
  await a.waitFor("链接地址无效");
  expect(a.windowIds().length).toBe(3);
});
test("起点七猫同号不同窗，主窗口关闭时子窗口一起关闭", async () => {
  const a = await start();
  for (const [label, host] of [
    ["起点中文网", "www.qidian.com"],
    ["七猫中文网", "www.qimao.com"],
  ]) {
    await a.press(label);
    await a.press("本机历史");
    if (label === "七猫中文网") await a.press("男频大热榜");
    await a.waitFor("共 3 本作品");
    await a.press("id:rankTitle-100");
    expect(a.windowIds().includes("rank-book-" + host + "-100")).toBe(true);
  }
  expect(a.windowIds().length).toBe(3);
  await a.window("main").pressClose();
  expect(a.windowIds().length).toBe(0);
});
test("历史封面需点击，关闭抓取时隐藏，图片加载失败回退书名首字", async () => {
  const coverUrl = "https://p3.fqnovelpic.com/novel-pic/abc.png";
  const rows = [
    {
      id: "1",
      title: "海岸",
      category: "都市高武",
      author: "甲",
      value: "12万",
      coverUrl,
    },
  ];
  const a = await open("./RankProbe.tsx", {
    width: 1440,
    height: 980,
    network: {},
    platform: "macos",
    storage: {
      "qa/rank-fanqie-1_2_1014.json": JSON.stringify([
        { day: "2026-01-03", rows },
      ]),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("id:rankCoverFallback-1");
  expect(a.shows("id:rankCover-1")).toBe(false);
  await a.press("id:rankCoverFallback-1");
  await a.waitFor("id:rankCover-1");
  await a.press("关闭");
  await a.waitFor("id:rankCoverFallback-1");
  expect(a.shows("id:rankCover-1")).toBe(false);
  await a.press("手动");
  await a.failImages(coverUrl);
  if (!a.shows("id:rankCover-1")) await a.press("id:rankCoverFallback-1");
  await a.waitFor("海");
  expect(a.shows("id:rankCover-1")).toBe(false);
});
test("联网读取当前榜单后可见封面自动显示，图片失败不影响榜单", async () => {
  const cover = "https://p3.fqnovelpic.com/novel-pic/b.png";
  const body =
    '<ul class="muye-rank-book-list"><li class="rank-book-item"><div class="book-cover"><img src="' +
    cover +
    '"></div><p class="title"><a href="/page/222">春天</a></p><p class="author"><a><span>甲</span></a></p><p class="book-item-count">5万人在读</p></li></ul>';
  const a = await open("../../App.tsx", {
    width: 1420,
    height: 920,
    platform: "macos",
    network: { "GET https://fanqienovel.com/rank/1_2_1014": { body } },
  });
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.press("都市高武");
  await a.press("读取当前分类榜单");
  await a.waitFor("id:rankCover-222");
  await a.failImages(cover);
  await a.waitFor("id:rankCoverFallback-222");
  await a.waitFor("春");
  await a.waitFor("春天");
});
