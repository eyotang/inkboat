import { newStudyProject } from "../../src/core/studyCheckpoint";
import { open, test, expect } from "nsh/test";
import { initial, book, chapter } from "../../src/core/library";
import { studyHash } from "../../src/exchange/breakdown";
async function start(reference = false, length = 18) {
  const d = initial();
  delete d.starterId;
  d.books = ["白露渡", "南城旧事"].map((name, i) => {
    const b = book(i + 1);
    b.localBookId = i + 1;
    b.name = name;
    b.studySource = reference && i === 0;
    if (b.studySource)
      b.studyProject = {
        ...newStudyProject(),
        id: -11,
        recipes: [
          {
            id: "recipe:breakdown:-11:a",
            title: "悬念递进",
            createdAt: 12,
            steps: [
              { position: "开篇", tasks: "让渡船提前离岸，留下未解的问题。" },
              { position: "转折", tasks: "用旧船票揭开误会。" },
            ],
          },
        ],
      };
    b.chapters = Array.from({ length: length + i * 2 }, (_, j) => {
      const c = chapter(j + 1);
      c.title = ["渡口", "归客", "旧船票", "星夜", "追踪", "江上来信"][j % 6];
      c.body = "日暮，渡船已经离岸。" + j;
      const peak = ((j * 3 + i * 2) % 5) + 1;
      if (i === 1 || j !== 6)
        c.agentPace = {
          key: studyHash(JSON.stringify({ 章题: c.title, 正文: c.body })),
          payoffPeak: !i && j < 3 ? 0 : peak,
          payoffCount: i ? 2 : j < 3 ? 0 : 1,
          payoffTypes: !i && j < 3 ? [] : [j % 2 ? "反转" : "揭秘"],
          info: 2,
          oneLine: "渡船离岸，岸边传来呼喊。",
          endHook:
            i || j % 3
              ? { type: j % 3 ? "悬念" : "危机", strength: peak }
              : undefined,
        };
      return c;
    });
    return b;
  });
  d.lastBookId = 2;
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    width: 1440,
    height: 900,
    network: {},
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.waitFor("进入拆解工作台");
  await a.press("进入拆解工作台");
  await a.waitFor("id:studyMore");
  return a;
}
test("拆书节奏抽屉保留主图，检索作品后对比，五列明细区分缺章和缺卡", async () => {
  const a = await start();
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.waitFor("章节卡节奏");
  expect(a.texts().some((t) => t.includes("已索引 17/18"))).toBe(true);
  expect(a.layout("id:studyPacingDrawer")!.width).toBe(893);
  expect(a.layout("id:studyPacingDrawer")!.x).toBe(547);
  await a.waitFor("每章爽点");
  await a.waitFor("章末钩子类型");
  await a.waitFor("爽点类型");
  await a.waitFor("开篇三章");
  await a.press("选择对标书");
  await a.type("id:pacingBookSearch", "不存在");
  await a.waitFor("没有匹配的作品");
  await a.clear("id:pacingBookSearch");
  await a.type("id:pacingBookSearch", "南城");
  await a.press("对比 · 南城旧事");
  expect(a.shows("id:comparePacingChart")).toBe(false);
  await a.press("对比节奏");
  await a.waitFor("id:comparePacingChart");
  expect(a.shows("id:indexPacingChart")).toBe(true);
  await a.waitFor("取消对比");
  expect(a.texts().some((t) => t.includes("连续 3 章没有爽点"))).toBe(true);
  await a.press("查看逐章数据");
  await a.waitFor("未索引");
  await a.waitFor("我的书·章末钩");
  await a.waitFor("对标书·爽点");
  await a.waitFor("悬念·4");
  await a.waitFor("—");
  await a.waitFor("第 20 章");
  await a.press("取消对比");
  await a.press("手评与拆解评分");
  await a.waitFor("预览缺少的 5 章");
});
test("从拆书项目打开时以自有作品为诊断对象，关闭恢复原来章节和筛选", async () => {
  const a = await start(true);
  await a.press("id:studyChapter-3");
  await a.press("id:studyFilter-待拆");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("选择你的作品");
  await a.press("对比 · 南城旧事");
  await a.press("对比节奏");
  await a.waitFor("id:comparePacingChart");
  expect(
    a
      .texts()
      .some(
        (t) => t.includes("我的书 · 南城旧事") && t.includes("对标 · 白露渡"),
      ),
  ).toBe(true);
  expect(a.texts().some((t) => t.includes("连续 3 章没有爽点"))).toBe(false);
  await a.keyboard.press("escape");
  expect(a.shows("id:studyPacingDrawer")).toBe(false);
  expect(a.accessibility("id:studyChapter-3")?.selected).toBe(true);
  expect(a.accessibility("id:studyFilter-待拆")?.selected).toBe(true);
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.setViewport(500, 820);
  await a.wait(150);
  expect(a.layout("id:studyPacingDrawer")!.width).toBe(340);
  await a.press("id:studyPacingBackdrop", { position: { x: 15, y: 90 } });
  expect(a.shows("id:studyPacingDrawer")).toBe(false);
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("id:closeStudyPacing");
  expect(a.shows("id:studyPacingDrawer")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("拆书配方删除二次确认，取消与关闭抽屉保留原记录", async () => {
  const a = await start(true);
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.waitFor("可复用配方");
  const remove = "id:recipeRemove-recipe:breakdown:-11:a";
  await a.press(remove);
  await a.waitFor("删除这条配方？");
  await a.press("取消");
  await a.waitFor("悬念递进");
  await a.press(remove);
  await a.keyboard.press("escape");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  expect(a.shows("确认删除配方")).toBe(false);
  await a.press(remove);
  await a.press("确认删除配方");
  await a.waitFor("配方已删除");
  expect(a.shows("悬念递进")).toBe(false);
  await a.wait(350);
  const owner = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(owner.studyProject.recipes[0].deletedAt > 12).toBe(true);
  expect(owner.chapters.length).toBe(18);
  expect(a.requests().length).toBe(0);
});
test("长书逐章明细连续滚动至较长一侧末章，收起后不残留表格", async () => {
  const a = await start(true, 105);
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("选择你的作品");
  await a.press("对比 · 南城旧事");
  await a.press("对比节奏");
  await a.press("查看逐章数据");
  await a.waitFor("id:pacingTableList");
  await a.scroll("id:studyPacingBody", 5000);
  await a.wait(300);
  await a.scroll("id:pacingTableList", 8000);
  await a.waitFor("第 107 章");
  await a.press("收起逐章数据");
  expect(a.shows("id:pacingTableList")).toBe(false);
});
