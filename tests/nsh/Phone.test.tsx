import { test, expect, open } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

const verse = ["海面上亮起了第一盏灯。", "风停了。", "“他们回来了。”"].join(
  "\n",
);
const long = Array(48).fill(verse).join("\n");
async function desk(body = verse, width = 1512, scale = 0) {
  const data = initial(),
    b = data.books[0];
  b.chapters[0].body = body;
  b.chapters.push({ ...chapter(2), body: "第二章正文" });
  data.preferences.scale = scale;
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width,
    height: 875,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  await a.wait(230);
  return a;
}
type Desk = Awaited<ReturnType<typeof desk>>;
const progress = (a: Desk) =>
  Number(
    a
      .texts()
      .find((t) => /^\d+%$/.test(t))
      ?.slice(0, -1),
  );
const rect = (a: Desk, name: string) => a.layout("id:" + name)!;
test("先滚动正文再打开手机，重开预览也跟随本章最新位置", async () => {
  const a = await desk(long);
  await a.scroll("id:draft", 1600);
  await a.wait(230);
  const y = rect(a, "chapterThumb").y;
  await a.press("id:rail-预览");
  await a.wait(350);
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(rect(a, "chapterThumb").y).toBe(y);
  expect(y > 110).toBe(true);
  expect(progress(a) > 0).toBe(true);
  const first = progress(a);
  await a.press("收起预览");
  await a.wait(190);
  await a.scroll("id:draft", 1800);
  await a.wait(250);
  await a.press("id:rail-预览");
  await a.wait(350);

  expect(progress(a) > first).toBe(true);
});
test("重排后页脚进度与两端位置一致，读到底、回到开头、切章保持一致", async () => {
  const a = await desk(long);
  await a.press("id:rail-预览");
  await a.wait(220);
  const top = rect(a, "chapterTitle").y;
  await a.scroll("id:draft", 1800);
  await a.wait(240);
  const first = progress(a);
  expect(first > 0).toBe(true);
  await a.scroll("id:phoneStage", 1000);
  await a.press("320");
  await a.press("灵动岛");
  await a.wait(300);

  expect(Math.abs(progress(a) - first) <= 1).toBe(true);
  await a.scroll("id:phoneReader", 50000);
  await a.wait(360);
  expect(progress(a)).toBe(100);
  const bottom = rect(a, "chapterThumb");
  expect(bottom.y + bottom.height).toBe(839);
  await a.scroll("id:draft", -50000);
  await a.wait(320);
  expect(progress(a)).toBe(0);
  expect(rect(a, "chapterTitle").y).toBe(top);
  await a.scroll("id:phoneReader", 2200);
  await a.wait(300);
  expect(progress(a) > 0).toBe(true);
  await a.press("id:chapter-1");
  await a.wait(350);
  expect(progress(a)).toBe(0);
  expect(rect(a, "chapterTitle").y).toBe(top);
  expect(a.value("id:draft")).toBe("第二章正文");
});
test("逐段去空行和行首尾空白，段距 18 点，章题与正文留白不随界面放大", async () => {
  for (const scale of [1, 18 / 14]) {
    const body = "  海上  \n\n　\n  灯塔  \n 灯塔 \n";
    const a = await desk(body, 1512, scale);
    await a.press("id:rail-预览");
    await a.waitFor("id:phoneParagraph-2");
    const one = rect(a, "phoneParagraph-0"),
      two = rect(a, "phoneParagraph-1");
    expect(Math.abs(rect(a, "phoneTitle").height - 28.35) < 1).toBe(true);
    expect(one.height).toBe(29);
    // The headless host snaps boxes to whole points. Compare baselines
    // against 16 × 1.8 plus the original 18 pt paragraph margin.
    expect(Math.abs(two.y - one.y - (28.8 + 18)) < 1).toBe(true);
    expect(
      Math.abs(rect(a, "phoneText").height - (3 * 28.8 + 2 * 18)) < 1,
    ).toBe(true);
    expect(a.shows("id:phoneParagraph-3")).toBe(false);
    expect(a.texts().filter((t) => t === "灯塔").length >= 2).toBe(true);
    expect(a.value("id:draft")).toBe(body);
  }
});
test("状态栏与屏幕按机型排版，滑块按五点步长，重启保留档位", async () => {
  const a = await desk("");
  await a.press("id:rail-预览");
  await a.waitFor("当前章节暂无正文");
  await a.scroll("id:phoneStage", 1000);
  for (const [shape, width, w, h, status] of [
    ["刘海屏", 375, 118, 28, 36],
    ["灵动岛", 390, 92, 26, 40],
    ["挖孔屏", 320, 16, 16, 38],
    ["刘海屏", 430, 118, 28, 36],
  ] as const) {
    await a.press("id:phone-" + shape);
    await a.press("id:phone-" + width);
    await a.wait(120);
    expect(rect(a, "phoneScreen").width).toBe(width);
    expect(rect(a, "phoneShell").height).toBe(
      Math.round((width * 812) / 375) + 18,
    );
    expect(rect(a, "phoneCutout").width).toBe(w);
    expect(rect(a, "phoneCutout").height).toBe(h);
    expect(rect(a, "phoneStatus").height).toBe(status);
    expect(rect(a, "phoneReader").height).toBe(
      Math.round((width * 812) / 375) - status - 34,
    );
    expect(a.accessibility("id:phone-" + shape)?.selected).toBe(true);
    expect(a.accessibility("id:phone-" + width)?.selected).toBe(true);
    if (rect(a, "phoneControls").clipped) await a.scroll("id:phoneStage", 1000);
    expect(rect(a, "phoneControls").clipped).toBe(false);
  }
  await a.press("灵动岛");
  await a.press("id:phone-375");
  await a.drag("label:手机宽度", { x: 90, y: 0 });
  await a.wait(560);
  const stored = JSON.parse(a.storage()["library.v1"]).preferences;
  expect(stored.phoneWidth).toBe(395);

  const next = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    storage: a.storage(),
    network: {},
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("id:phoneScreen");
  expect(rect(next, "phoneScreen").width).toBe(stored.phoneWidth);
  expect(rect(next, "phoneStatus").height).toBe(40);
  expect(next.requests().length).toBe(0);
});
test("长单段输入框和手机互相跟随，关闭预览后只保留稿件", async () => {
  const body = "春潮带雨晚来急。".repeat(520);
  const a = await desk(body);
  await a.press("id:rail-预览");
  await a.waitFor("id:previewDraftScroll");
  await a.scroll("id:previewDraftScroll", 1200);
  await a.wait(250);
  const y = rect(a, "draft").y;
  expect(y < 0).toBe(true);
  expect(progress(a) > 0).toBe(true);
  await a.scroll("id:phoneReader", 780);
  await a.wait(270);
  expect(rect(a, "draft").y < y - 200).toBe(true);
  await a.press("收起预览");
  expect(a.value("id:draft")).toBe(body);
  expect(a.shows("id:phoneScreen")).toBe(false);
});
test("正文插入、预览开合和撤销仍使用同一多段编辑器", async () => {
  const a = await desk();
  await a.type("id:draft", "归舟");
  const changed = a.value("id:draft")!;
  expect(changed.includes("归舟")).toBe(true);
  await a.press("id:rail-预览");
  expect(a.shows("id:formattedDraft")).toBe(true);
  await a.press("撤销");
  expect(a.value("id:draft")).toBe(verse);
  await a.press("收起预览");
  await a.press("重做");
  expect(a.value("id:draft")).toBe(changed);
});
test("连续 36 段按小数行高累计，缩窄侧栏时保留选定排版宽度", async () => {
  const a = await desk(Array(36).fill("海上有风。").join("\n"));
  await a.press("id:rail-预览");
  await a.waitFor("id:phoneParagraph-35");
  await a.wait(240);
  const original = rect(a, "phoneText");
  expect(Math.abs(original.height - (36 * 28.8 + 35 * 18)) < 1).toBe(true);
  await a.drag("id:writingPanelResize", { x: 160, y: 0 });
  await a.wait(200);
  expect(rect(a, "writingPanel").width).toBe(360);
  expect(rect(a, "phoneScreen").width).toBe(375);
  expect(rect(a, "phoneText").height).toBe(original.height);
  await a.scroll("id:phoneStage", 800);
  for (const id of [
    "phone-320",
    "phone-430",
    "phone-挖孔屏",
    "phone-刘海屏",
    "phoneWidth",
  ])
    expect(rect(a, id).clipped).toBe(false);
});
