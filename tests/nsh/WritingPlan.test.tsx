import { test, open, expect } from "nsh/test";
import { initial, chapter, write, decode } from "../../src/core/library";

async function desk(edit?: (data: ReturnType<typeof initial>) => void) {
  const data = initial();
  data.books[0].name = "雾港来信";
  data.books[0].chapters.push(chapter(2));
  edit?.(data);
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    clock: {},
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  const press = async (id: string) => a.press("id:" + id);
  const openPlan = async () => {
    await press("writingPlanEntry");
    await a.waitFor("id:writingPlanPanel");
  };
  const saved = async () => {
    await a.wait(900);
    return decode(a.storage()["library.v1"]);
  };
  const target = async (text: string) => {
    await press("planSettings");
    await a.clear("id:writingPlanTarget");
    await a.type("id:writingPlanTarget", text);
    await press("planSave");
  };
  return { a, press, openPlan, saved, target };
}
test("在写作台打开可交互浮窗，显示与底栏一致的每日计划，继续写作不失焦", async () => {
  const { a, press, openPlan } = await desk();
  const rect = a.layout("id:draft");
  await openPlan();
  expect(a.layout("id:draft")).toEqual(rect);
  expect(a.layout("id:writingPlanPanel")!.width).toBe(340);
  expect(a.layout("id:writingPlanRing")!.width).toBe(232);
  expect(Math.abs(a.layout("id:writingPlanRing")!.y - 251.5) <= 0.5).toBe(true);
  expect(a.shows("今日计划 4,000 字")).toBe(true);
  await a.clock!.fastForward(20000);
  expect(a.shows("静待落笔")).toBe(true);
  await a.type("id:draft", "雾散。");
  expect(a.shows("静心书写中")).toBe(true);
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 3,997 字",
  );
  await press("writingPlanEntry");
  expect(a.shows("id:writingPlanPanel")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("暂停后仍按真实经过时间计算，浮窗关闭不清空时间，切章保留，回书架重置", async () => {
  const { a, openPlan, press } = await desk();
  await a.type("id:draft", "江南有雨。");
  await a.clock!.fastForward(5100);
  await openPlan();
  expect(a.shows("静心书写中")).toBe(true);
  expect(a.shows("00:00:02")).toBe(true);
  expect(a.shows("9,000")).toBe(true);
  await press("planClose");
  await a.clock!.fastForward(62000);
  await openPlan();
  await a.waitFor("笔尖小憩");
  expect(a.shows("00:01:05") || a.shows("00:01:06")).toBe(true);
  await a.drag("id:planDrag", { x: 900, y: 20 });
  await press("chapter-1");
  expect(a.shows("笔尖小憩")).toBe(true);
  await a.type("id:draft", "舟。");
  expect(a.shows("静心书写中")).toBe(true);
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 3,993 字",
  );
  await press("writingExit");
  await a.press("退出书籍");
  await a.waitFor("id:worksScroll");
  await a.press("首页");
  await a.waitFor("继续写作");
  await a.press("继续写作");
  expect(a.shows("id:writingPlanPanel")).toBe(false);
  await openPlan();
  expect(a.shows("静待落笔")).toBe(true);
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 3,993 字",
  );
});
test("目标输入支持上下键和步进按钮，取消无副作用，保存只更新手写目标并可重开", async () => {
  const { a, openPlan, press, saved, target } = await desk();
  await openPlan();
  const before = (await saved()).preferences;
  await press("planSettings");
  await a.type("id:writingPlanTarget", "");
  await a.keyboard.press("up");
  expect(a.value("id:writingPlanTarget")).toBe("4100");
  await press("planDecrease");
  expect(a.value("id:writingPlanTarget")).toBe("4000");
  await press("planIncrease");
  await press("planCancel");
  expect((await saved()).preferences.otherDaily).toBe(4000);
  await target("100");
  await a.waitFor("已更新写作计划");
  const prefs = (await saved()).preferences;
  expect(prefs.otherDaily).toBe(100);
  expect(prefs.modelDaily).toBe(before.modelDaily);
  expect(prefs.daily).toBe(100 + before.modelDaily);
  await a.type("id:draft", "星".repeat(100));
  await a.waitFor("已达成");
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe("计划：剩 0 字");
  await a.type("id:draft", "星".repeat(7));
  expect(a.accessibility("id:writingPlanFooter")!.label).toBe(
    "今日超额 7%，笔耕不辍",
  );
  await target("200");
  await a.waitFor("已完成 54%");
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe("计划：剩 93 字");
  await saved();
  const cold = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    storage: a.storage(),
  });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  await cold.press("id:writingPlanEntry");
  expect(cold.shows("已完成 54%")).toBe(true);
  expect(cold.shows("静待落笔")).toBe(true);
});
test("粘贴计手写字数但不开计时，删除只扣本次净增，模型来源排除", async () => {
  const { a, openPlan, press } = await desk((d) => {
    d.preferences.wordCountMode = "text";
    write(d.books[0].chapters[0], "星空。", new Date(), true);
  });
  await openPlan();
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 4,000 字",
  );
  await a.paste("id:draft", { text: "船来！" });
  await a.clock!.fastForward(15000);
  expect(a.shows("静待落笔")).toBe(true);
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 3,998 字",
  );
  await a.keyboard.press("backspace");
  await a.keyboard.press("backspace");
  expect(a.shows("静待落笔")).toBe(true);
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 3,999 字",
  );
  await a.type("id:draft", "灯");
  expect(a.shows("静心书写中")).toBe(true);
  await press("planClose");
});
test("富文本与普通正文走同一计时入口，纯样式变更不启动计时", async () => {
  const { a, openPlan } = await desk((data) => {
    data.books[0].chapters[0].body = "晨光\n渡船";
  });
  await openPlan();
  await a.type("id:draft", "");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+b");
  expect(a.shows("静待落笔")).toBe(true);
  await a.keyboard.press("mod+down");
  await a.type("id:draft", "将至。");
  await a.waitFor("静心书写中");
  expect(a.accessibility("id:writingPlanEntry")!.label).toBe(
    "计划：剩 3,997 字",
  );
});
test("拖动保存面板位置，缩放窗口时标题和设置按钮留在当前视口，冷启动还原", async () => {
  const { a, press, openPlan } = await desk();
  await openPlan();
  await a.drag("id:planDrag", { x: 1032, y: 40 });
  const actual = a.layout("id:writingPlanPanel")!;
  expect([actual.x, actual.y]).toEqual([1064, 160]);
  await press("planClose");
  await openPlan();
  expect(a.layout("id:writingPlanPanel")).toEqual(actual);
  await a.setViewport(855, 560);
  const pos = a.layout("id:writingPlanPanel")!;
  expect(pos.x + pos.width <= 855 && pos.y + pos.height <= 560).toBe(true);
  expect(a.layout("id:planSettings")!.clipped).toBe(false);
  await a.setViewport(1512, 875);
  expect(a.layout("id:writingPlanPanel")).toEqual(actual);
  const cold = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    storage: a.storage(),
  });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  await cold.press("id:writingPlanEntry");
  expect(cold.layout("id:writingPlanPanel")).toEqual(actual);
});
test("未设置目标、范围约束、上下限及 Esc 取消", async () => {
  const { a, openPlan, target, press, saved } = await desk((d) => {
    d.preferences.otherDaily = 0;
    d.preferences.daily = d.preferences.modelDaily;
  });
  await openPlan();
  expect(a.shows("今日计划 未设置")).toBe(true);
  await target("12");
  expect((await saved()).preferences.otherDaily).toBe(100);
  await target("21000");
  expect((await saved()).preferences.otherDaily).toBe(20000);
  await press("planSettings");
  expect(a.enabled("id:planIncrease")).toBe(false);
  await press("planDecrease");
  await a.keyboard.press("escape");
  await a.wait(400);
  expect(a.shows("id:writingPlanTarget")).toBe(false);
  expect((await saved()).preferences.otherDaily).toBe(20000);
});
