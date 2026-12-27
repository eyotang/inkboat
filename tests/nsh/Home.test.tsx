import { open, test, expect } from "nsh/test";
import { initial, book, write } from "../../src/core/library";
import { plan } from "../../src/core/plans";
const opts = { width: 500, height: 475, platform: "macos" as const };
function fixture() {
  const l = initial();
  l.books[0].name = "归航";
  l.books[0].chapters[0].body = "浪";
  l.books.push({ ...book(2), localBookId: 2, name: "归航" });
  l.books[1].plans.push({
    ...plan(),
    title: "月港",
    idea: "漂流的瓶子",
    direction: "冒险",
  });
  const raw = JSON.stringify(l);
  return { "library.v1": raw, "library.v1.backup": raw };
}
test("首页首屏和直接入口，宽窄窗不自动发送", async () => {
  for (const width of [500, 756, 1180]) {
    const a = await open("../../App.tsx", { ...opts, width, storage: fixture() });
    await a.waitFor("已保存");
    for (const label of [
      "继续写作",
      "工作流建书",
      "竞品拆书",
      "封面制作",
      "灵感速记",
    ]) {
      const target = label === "继续写作" ? label : "id:quick-" + label;
      console.log(width, label, a.layout(target));
      expect(a.layout(target)?.clipped).toBe(false);
    }
    for (const [label, target] of [
      ["听书", "从头朗读本章"],
      ["模型管理", "我的模型"],
      ["工作流建书", "新建工作流草稿"],
      ["封面制作", "确认本机生成封面"],
      ["备份与恢复", "选择砚舟 ZIP"],
    ]) {
      await a.press(label);
      await a.waitFor(target);
      await a.press("书架");
      if (label === "听书") await a.press("返回首页");
    }
    await a.press("id:quick-竞品拆书");
    await a.waitFor("筛选与选章");
    await a.press("返回首页");
    await a.press("Agent 写作");
    await a.waitFor("新对话");
    await a.press("返回首页");
    await a.press("码字统计");
    await a.waitFor("今日概览 · 共 0 字");
    await a.press("返回首页");
    expect(a.requests().length).toBe(0);
  }
});
test("首页汇总两本书，净增与统计页一致，未标来源不会归到手写", async () => {
  const l = JSON.parse(fixture()["library.v1"]);
  const c = l.books[0].chapters[0],
    other = l.books[1].chapters[0],
    now = new Date();
  write(c, "浪花飘过", now, false, "key");
  write(c, "浪花飘过远处", now, false, "paste");
  write(other, "孤舟", now, true);
  write(other, "孤舟上", now);
  c.deductions = { [Object.keys(c.days)[0]]: 1 };
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  await a.waitFor("今日净增 7 字");
  await a.waitFor("今日累计输入 8 字 · 手写 3 · 粘贴 2");
  await a.waitFor("来源未明 1 字 · 模型采纳占净增 29%");
  await a.press("码字统计");
  await a.waitFor("今日概览 · 共 7 字");
  await a.waitFor("今日手写输入 3 · 粘贴 2 · 来源未明 1");
  expect(a.requests().length).toBe(0);
});
async function openBookNote(a: Awaited<ReturnType<typeof open>>) {
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "灵感速记");
  await a.keyboard.press("enter");
  await a.waitFor("查看本书灵感");
}
test("全局搜索的本书速记跨书隔离，未收录草稿重开可续，收录后只入本书一次", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture() });
  await a.waitFor("已保存");
  await openBookNote(a);
  await a.type("id:homeNote", "#航线 北风起");
  await a.wait(360);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await openBookNote(b);
  expect(b.value("id:homeNote")).toBe("#航线 北风起");
  await b.press("存为灵感卡");
  await b.wait(350);
  const l = JSON.parse(b.storage()["library.v1"]);
  expect(l.books[0].jot).toBe("");
  expect(l.books[0].cards.length).toBe(1);
  expect(l.books[0].cards[0].tag).toBe("航线");
  expect(l.books[1].cards.length).toBe(0);
  expect(b.shows("存为灵感卡")).toBe(false);
  await b.press("北风起");
  await b.waitFor("收起参考");
  expect(b.requests().length).toBe(0);
});
test("设置隐藏首页入口后重开可恢复，搜索仍可访问", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture() });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("菜单管理");
  await a.press("id:settings-menu-榜单风向");
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  expect(b.shows("榜单风向")).toBe(false);
  await b.press("打开导航");
  await b.waitFor("id:nav-我的作品");
  expect(b.shows("id:nav-榜单风向")).toBe(false);
  await b.press("id:nav-首页");
  await b.waitUntil(() => !b.shows("id:homeDrawer"));
  await b.keyboard.press("mod+k");
  await b.type("id:globalQuery", "榜单风向");
  await b.keyboard.press("enter");
  await b.waitFor("读取男频");
  await b.press("关闭搜索");
  await b.press("设置");
  await b.press("菜单管理");
  await b.press("恢复默认菜单");
  await b.press("id:settings-save");
  await b.waitUntil(() => !b.shows("id:settings-save"));
  if (!b.shows("榜单风向")) await b.press("书架");
  await b.waitFor("榜单风向");
  expect(b.requests().length).toBe(0);
});
test("跨书查找工作流草稿并返回发起书续编", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture() });
  await a.waitFor("已保存");
  await a.press("工作流历史");
  await a.type("id:workflowFind", "月港");
  await a.press("未建书");
  await a.waitFor("发起作品 · 归航 #2");
  await a.press("继续方案");
  expect(a.value("id:plan-idea")).toBe("漂流的瓶子");
  await a.type("id:plan-idea", "新");
  await a.wait(360);
  const l = JSON.parse(a.storage()["library.v1"]);
  expect(l.index).toBe(1);
  expect(l.books[0].plans.length).toBe(0);
  expect(l.books[1].plans[0].idea.includes("新")).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("同名作品按组和设定搜索，切到选中书导出，清空搜索可回到书架", async () => {
  const l = JSON.parse(fixture()["library.v1"]);
  l.books[1].groupOverride = "海港";
  l.books[1].notes = "山巅神社";
  l.books[1].chapters[0].body = "仅第二本";
  const a = await open("../../App.tsx", {
    ...opts,
    width: 1150,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.waitFor("找到 2 部作品");
  await a.press("列表查看");
  await a.waitFor("卡片查看");
  await a.press("海港 · 1");
  await a.type("id:findBooks", "不存在");
  await a.waitFor("没有匹配作品");
  await a.press("清空搜索");
  await a.waitFor("找到 1 部作品");
  await a.press("全部作品 · 2");
  await a.type("id:findBooks", "神社");
  await a.waitFor("找到 1 部作品");
  await a.press("导出作品");
  await a.waitFor("当前作品 · 归航 #2");
  await a.press("返回正文");
  expect(a.value("id:draft")).toBe("仅第二本");
  await a.press("书架");
  await a.press("我的作品");
  await a.press("未分组 · 1");
  await a.press("编辑作品");
  await a.waitFor("作品设定");
  await a.type("id:workNotes", "第一本设定");
  await a.press("设定");
  expect(a.value("id:draft")).toBe("浪");
  expect(a.requests().length).toBe(0);
  await a.wait(360);
  const next = JSON.parse(a.storage()["library.v1"]);
  expect(next.books[0].notes).toBe("第一本设定");
  expect(next.books[1].notes).toBe("山巅神社");
});
test("建书后重开和改名，工作流历史仍按编号打开，复制方案清除旧关联", async () => {
  const l = JSON.parse(fixture()["library.v1"]);
  Object.assign(l.books[1].plans[0], {
    step: 3,
    platform: "连载",
    reader: "青年",
    genre: "冒险",
    outline: "归航\n第一章",
    settings: "山顶",
  });
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  await a.press("工作流历史");
  await a.press("继续方案");
  await a.press("按方案建书并编辑");
  await a.type("id:draft", "新书专属");
  await a.wait(360);
  const next = JSON.parse(a.storage()["library.v1"]);
  expect(next.books[1].plans[0].resultBookId).toBe(next.books[2].localBookId);
  next.books[2].name = "月亮湾";
  next.index = 0;
  const b = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(next) },
  });
  await b.waitFor("已保存");
  await b.press("工作流历史");
  await b.press("已建书");
  await b.press("继续写作 · 月亮湾");
  expect(b.value("id:draft")).toBe("新书专属");
  await b.press("书架");
  await b.press("工作流历史");
  await b.press("复制为新方案");
  await b.wait(360);
  const rows = JSON.parse(b.storage()["library.v1"]).books[1].plans;
  expect(rows.length).toBe(2);
  expect(rows[1].created).toBe(false);
  expect("resultBookId" in rows[1]).toBe(false);
  expect(b.requests().length).toBe(0);
});
test("本书收录联动速记不重复或清空原卡，下一条单独保存", async () => {
  const l = JSON.parse(fixture()["library.v1"]);
  l.books[0].jot = "潮汐";
  l.books[0].cards.push({
    title: "原题",
    content: "潮汐",
    removed: false,
    kind: "灵感",
    syncJot: true,
  });
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  await openBookNote(a);
  await a.press("存为灵感卡");
  await a.type("id:homeNote", "第二条");
  expect(a.value("id:homeNote")).toBe("第二条");
  await a.press("存为灵感卡");
  await a.wait(360);
  const rows = JSON.parse(a.storage()["library.v1"]).books[0].cards;
  expect(rows.length).toBe(2);
  expect(rows[0].content).toBe("潮汐");
  expect(rows[0].title).toBe("原题");
  expect(rows[1].content).toBe("第二条");
  expect("syncJot" in rows[0]).toBe(false);
});
test("窄窗导航不重进当前页，Esc 保留作品页，越过断点后清除抽屉", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    width: 1024,
    height: 830,
    storage: fixture(),
  });
  await a.waitFor("已保存");
  const openMenu = async () => {
    await a.press("打开导航");
    await a.wait(420);
    expect(a.layout("id:homeDrawer")?.width).toBe(280);
  };
  await openMenu();
  expect(a.accessibility("id:nav-首页")?.selected).toBe(true);
  await a.press("id:nav-我的作品");
  await a.waitFor("创建作品");
  await a.waitUntil(() => !a.shows("id:homeDrawer"));
  await openMenu();
  expect(a.accessibility("id:nav-我的作品")?.selected).toBe(true);
  await a.keyboard.press("escape");
  await a.waitUntil(() => !a.shows("id:homeDrawer"));
  expect(a.shows("创建作品")).toBe(true);
  await openMenu();
  await a.press("id:nav-我的作品");
  await a.waitUntil(() => !a.shows("id:homeDrawer"));
  expect(a.shows("创建作品")).toBe(true);
  await openMenu();
  await a.setViewport(1025, 830);
  await a.waitFor("id:homeRail");
  expect(a.layout("id:homeRail")?.width).toBe(56);
  await a.setViewport(500, 475);
  await a.waitFor("打开导航");
  expect(a.shows("id:homeDrawer")).toBe(false);
  await openMenu();
  await a.press("id:nav-设置");
  await a.waitFor("菜单管理");
  expect(a.requests().length).toBe(0);
});

test("主侧栏固定为图标，忽略旧折叠设置，窄窗仍使用导航抽屉", async () => {
  const options = { ...opts, width: 1440, height: 875 };
  const a = await open("../../App.tsx", options);
  await a.waitFor("id:homeRail");
  expect(a.layout("id:rail-首页")!.width).toBe(36);
  await a.hover("id:rail-我的作品");
  await a.waitFor("id:rail-hint");
  expect(a.layout("id:rail-hint")!.x >= 56).toBe(true);
  await a.press("id:搜索作品或功能");
  await a.waitFor("id:globalQuery");
  await a.keyboard.press("escape");
  expect(a.shows("id:home-rail-toggle")).toBe(false);
  const b = await open("../../App.tsx", {
    ...options,
    storage: { ...a.storage(), "home.railCollapsed": "1" },
  });
  await b.waitFor("id:homeRail");
  expect(b.shows("展开侧栏")).toBe(false);
  await b.setViewport(640, 720);
  await b.press("打开导航");
  await b.waitFor("id:homeDrawer");
  expect(b.shows("id:home-rail-toggle")).toBe(false);
  await b.setViewport(1440, 875);
  await b.waitFor("id:homeRail");
  expect(b.layout("id:homeRail")!.width).toBe(56);
  await b.press("id:rail-模型管理");
  await b.waitFor("id:models-page");
  expect(b.shows("收起侧栏")).toBe(false);
  expect(b.layout("id:homeRail")!.width).toBe(56);
});

test("Linux 平铺和缩放后左栏底部三项完整可见，设置可点击", async () => {
  const a = await open("./SearchProbe.tsx", {
    width: 1280, height: 690, platform: "linux",
  });
  await a.waitFor("id:homeRail");
  for (const [width, height] of [[1280, 690], [1100, 644], [640, 520], [480, 360]]) {
    await a.setViewport(width, height);
    const rail = a.layout("id:homeRail")!;
    expect(rail.y + rail.height <= height).toBe(true);
    for (const name of ["问题反馈", "检查更新", "设置"]) {
      const button = a.layout("id:rail-" + name)!;
      expect(button.clipped).toBe(false);
      expect(button.y + button.height <= height - 8).toBe(true);
    }
  }
  await a.press("id:rail-设置");
  await a.waitFor("设置中心");
});
