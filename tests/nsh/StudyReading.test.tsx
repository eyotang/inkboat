import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { studyPlan } from "../../src/core/report";
import { studyHash } from "../../src/exchange/breakdown";

test("长章跨屏定位保留分块段号，超出模型范围仍可阅读，切章重置滚动", async () => {
  const d = initial(),
    b = d.books[0];
  delete d.starterId;
  b.studySource = true;
  b.name = "云中来信";
  const lines = Array.from(
    { length: 426 },
    (_, i) => "第" + (i + 1) + "次潮起。",
  );
  lines[30] = "雨".repeat(1599) + "🌊" + "风".repeat(26);
  b.chapters = [
    { ...chapter(1), title: "长信", body: lines.join("\n\n"), studyId: 1 },
    { ...chapter(2), title: "残页", body: "" },
    { ...chapter(3), title: "新章", body: "浮云散，见月明。" },
  ];
  const analysis = {
    summary: "水涨又落。",
    outline: [
      { title: "序幕", startPara: 1, endPara: 2 },
      { title: "风雨", startPara: 31, endPara: 31 },
      { title: "云开", startPara: 399, endPara: 400 },
    ],
  };
  b.runs.push({
    task: "拆解",
    time: 1,
    model: "样例",
    inputTokens: 0,
    outputTokens: 0,
    applied: false,
    study: studyPlan(b, studyHash).items[0].key,
    studyId: 1,
    output: JSON.stringify(analysis),
  });
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 917,
    platform: "macos",
    network: {},
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  const view = "id:studyParagraphs",
    id = (n: number, part = 0) => "id:studyPassage-" + n + "-" + part;
  const inView = async (n: number) => {
    await a.waitFor(id(n));
    await a.wait(150);
    const row = a.layout(id(n))!,
      box = a.layout(view)!;
    expect(row.y >= box.y - 1 && row.y < box.y + box.height).toBe(true);
  };
  await inView(1);
  expect(a.shows(id(399))).toBe(false);
  await a.press("id:studyNode-2");
  await inView(31);
  expect(a.accessibility(id(31))?.selected).toBe(true);
  await a.scroll(view, 970);
  await a.waitFor(id(31, 1));
  expect(a.accessibility(id(31, 1))?.selected).toBe(true);
  await a.press("取消高亮");
  await a.press(id(31, 1));
  expect(a.accessibility("id:studyNode-2")?.selected).toBe(true);
  await a.press("id:studyNode-3");
  await inView(399);
  const y = a.layout(id(399))!.y;
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.waitFor("id:studyPacingDrawer");
  await a.press("id:closeStudyPacing");
  await a.wait(150);
  expect(a.layout(id(399))!.y).toBe(y);
  expect(a.accessibility("id:studyNode-3")?.selected).toBe(true);
  expect(a.accessibility(id(400))?.selected).toBe(true);
  expect(a.accessibility(id(401))?.selected).toBe(false);
  await a.scroll(view, 1400);
  await inView(426);
  await a.press("id:studyChapter-2");
  await a.waitFor("本章没有正文");
  expect(a.shows(id(426))).toBe(false);
  await a.press("id:studyChapter-3");
  await inView(1);
  expect(a.shows("取消高亮")).toBe(false);
  await a.press("id:studyChapter-1");
  await inView(1);
  expect(a.accessibility(id(1))?.selected).toBe(true);
  expect(a.requests().length).toBe(0);
});
