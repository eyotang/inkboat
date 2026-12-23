import { test, open, expect } from "nsh/test";
import { decode, initial, book, type Library } from "../../src/core/library";
function fixture() {
  const lib = initial(),
    b = lib.books[0];
  b.name = "南港纪事";
  b.chapters[0].body = "不上传正文";
  b.cards.push(
    {
      kind: "角色",
      title: "沈川",
      content: "保留旧资料",
      removed: false,
      character: { role: 0 },
      node: 11,
      canvasPosition: { x: 160, y: 40 },
      links: [
        { to: 12, label: "发小", relationType: "friend" },
        { to: 13, label: "宿敌", relationType: "enemy" },
      ],
    },
    {
      kind: "角色",
      title: "林知夏",
      content: "",
      removed: false,
      character: { role: 1 },
      node: 12,
      canvasPosition: { x: 40, y: 230 },
    },
    {
      kind: "角色",
      title: "岑野",
      content: "",
      removed: false,
      character: { role: 2 },
      node: 13,
      canvasPosition: { x: 280, y: 230 },
    },
    { kind: "角色", title: "已回收", content: "", removed: true },
    { kind: "设定", title: "仅设定", content: "", removed: false },
  );
  lib.books.push({
    ...book(2),
    localBookId: 2,
    name: "同名作品",
    cards: [
      {
        kind: "角色",
        title: "另一个角色",
        content: "",
        removed: false,
        node: 11,
      },
    ],
  });
  return lib;
}
async function desk(lib: Library = fixture(), width = 1440) {
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    width,
    height: 900,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  if (!a.shows("id:loreGraph")) await a.press("id:rail-角色");
  await a.press("id:loreGraph");
  await a.waitFor("id:characterCanvas");
  await a.wait(100);
  return a;
}
type App = Awaited<ReturnType<typeof desk>>;
async function read(a: App) {
  await a.wait(430);
  return decode(a.storage()["library.v1"]);
}
const first = "id:actor-0",
  second = "id:actor-1",
  third = "id:actor-2",
  edge = "id:actor-edge-0",
  handle = "id:actor-port-1-right";
test("角色画布从本书资料生成，改关系分类和标签后重开，旧资料未被覆盖", async () => {
  const a = await desk();
  expect(a.shows("已回收")).toBe(false);
  expect(a.shows("另一个角色")).toBe(false);
  expect(a.shows("仅设定")).toBe(false);
  await a.waitFor("发小");
  const pane = a.layout("id:characterCanvas")!,
    actor = a.layout(first)!;
  expect(pane.y).toBe(221);
  expect(actor.width).toBe(112);
  expect(actor.x - pane.x).toBe(104);
  expect(actor.y - pane.y).toBe(38);
  await a.press(edge);
  await a.waitFor("id:actor-label");
  expect(a.value("id:actor-label")).toBe("发小");
  await a.press("id:actor-type-family");
  await a.clear("id:actor-label");
  await a.type("id:actor-label", "兄妹");
  await a.press("id:actor-save");
  await a.waitFor("关系已保存");
  const saved = await read(a);
  const c = saved.books[0].cards[0];
  expect(c.content).toBe("保留旧资料");
  expect(c.links?.[0].relationType).toBe("family");
  expect(c.links?.[0].label).toBe("兄妹");
  expect(c.links?.[1].label).toBe("宿敌");
  expect(a.requests().length).toBe(0);
  const b = await desk(saved);
  await b.waitFor("兄妹");
});
test("端口拖到角色连线，反向重复拒绝，右键删除并确认", async () => {
  const a = await desk();
  await a.hover(second);
  await a.drag(handle, third);
  await a.waitFor("id:actor-editor");
  await a.type("id:actor-label", "同学");
  await a.press("id:actor-save");
  await a.waitFor("同学");
  await a.hover(third);
  await a.drag("id:actor-port-2-left", second);
  await a.waitFor("这两个角色已有连线，点击连线可编辑");
  await a.rightClick("id:actor-edge-2");
  await a.press("删除连线");
  await a.press("id:actor-keep");
  expect(a.shows("同学")).toBe(true);
  await a.rightClick("id:actor-edge-2");
  await a.press("删除连线");
  await a.press("id:actor-confirm");
  await a.waitFor("关系已删除");
  expect((await read(a)).books[0].cards[1].links?.length).toBe(0);
});
test("全屏、按光标缩放、平移、适应画布、Esc，移动角色后重开保持坐标", async () => {
  const a = await desk();
  await a.waitFor("75%");
  await a.press("id:actor-fullscreen");
  await a.waitFor("75%");
  expect(a.layout(first)!.x).toBe(116);
  await a.press("id:actor-fit");
  await a.waitFor("100%");
  const before = a.layout(first)!;
  await a.drag(first, { x: 38, y: -28 });
  expect(a.layout(first)!.x - before.x).toBe(38);
  expect(a.layout(first)!.y - before.y).toBe(-28);
  const s = await read(a);
  expect(s.books[0].cards[0].canvasPosition).toEqual({ x: 198, y: 12 });
  expect(s.books[0].cards.map((c) => c.title)).toEqual([
    "沈川",
    "林知夏",
    "岑野",
    "已回收",
    "仅设定",
  ]);
  await a.drag("id:actor-map", { x: -50, y: 65 });
  expect(a.layout(first)!.x < before.x).toBe(true);
  await a.wheel("id:actor-map", { y: -100 });
  expect(a.layout(first)!.width > before.width).toBe(true);
  await a.press("id:actor-fit");
  await a.press("id:actor-zoom-out");
  await a.waitFor("90%");
  await a.press("id:actor-zoom-in");
  await a.waitFor("100%");
  await a.keyboard.press("escape");
  await a.waitFor("id:loreGraph");
  expect(a.layout("id:characterCanvas")!.width < 410).toBe(true);
  await a.press("id:actor-fit");
  await a.waitFor("78%");
  const b = await desk(s);
  await b.press("id:actor-arrange");
  await b.waitFor("已按圆环重新排布");
  const cast = (await read(b)).books[0].cards;
  expect(cast[0].canvasPosition).toEqual({ x: 240, y: 40 });
  expect(cast[3].canvasPosition).toBe(undefined);
  expect(cast[4].canvasPosition).toBe(undefined);
  expect(a.requests().length).toBe(0);
});
test("无人物时右键新增，端口拖向空白即可新建连线，右键返回档案改名，人物移入回收站", async () => {
  const a = await desk(initial());
  await a.waitFor("还没有角色");
  await a.rightClick("id:actor-map");
  await a.press("id:actor-menu-新建角色");
  await a.waitFor("新角色");
  expect(a.shows("还没有角色")).toBe(false);
  await a.hover(first);
  await a.drag("id:actor-port-0-bottom", { x: 10, y: 140 });
  await a.waitFor("新建角色并连线");
  await a.press("新建角色并连线");
  await a.waitFor("id:actor-label");
  await a.press("id:actor-type-love");
  await a.type("id:actor-label", "初恋");
  await a.keyboard.press("enter");
  await a.waitFor("初恋");
  await a.rightClick(second);
  await a.press("编辑资料");
  await a.clear("id:loreName");
  await a.type("id:loreName", "榆青");
  await a.press("id:loreGraph");
  await a.waitFor("榆青");
  const s = (await read(a)).books[0].cards;
  expect(s.length).toBe(2);
  expect(s[1].title).toBe("榆青");
  expect(s[0].links?.[0].to).toBe(s[1].node);
  expect(s[0].links?.[0].relationType).toBe("love");
  await a.rightClick(first);
  await a.press("删除角色");
  await a.press("id:actor-keep");
  expect(a.shows("初恋")).toBe(true);
  await a.rightClick(first);
  await a.press("删除角色");
  await a.press("id:actor-confirm");
  await a.waitFor("角色已移至回收站");
  expect(a.shows("初恋")).toBe(false);
  expect(a.shows("榆青")).toBe(true);
  const cards = (await read(a)).books[0].cards;
  expect(cards[0].removed).toBe(true);
  expect(cards[0].links?.[0].label).toBe("初恋");
  expect(a.requests().length).toBe(0);
});
test("窄屏保留工具，点按端口连接，未保存关系保护、取消或继续保存，独立窗口收回后保持关系图", async () => {
  const a = await desk(fixture(), 850);
  for (const id of [
    "id:actor-arrange",
    "id:actor-zoom-out",
    "id:actor-zoom-in",
    "id:actor-fit",
    "id:actor-fullscreen",
  ])
    expect(a.layout(id)!.clipped).toBe(false);
  await a.press(second);
  await a.press(handle);
  await a.press(third);
  await a.waitFor("id:actor-label");
  await a.type("id:actor-label", "未确认");
  await a.press("id:loreProfile");
  await a.waitFor("关系尚未保存，请先保存或取消");
  expect(a.value("id:actor-label")).toBe("未确认");
  await a.press("id:actor-cancel");
  await a.press("id:actor-keep");
  expect(a.value("id:actor-label")).toBe("未确认");
  await a.press("id:actor-cancel");
  await a.press("id:actor-confirm");
  await a.rightClick("id:actor-edge-2");
  await a.press("编辑关系");
  expect(a.value("id:actor-label")).toBe("");
  await a.type("id:actor-label", "同学");
  await a.press("id:actor-save");
  const window = a.window("inkboat-角色");
  await a.press("id:writingPopout");
  await a.waitUntil(() => !!window.state());
  expect(window.state()!.bounds.size.width).toBe(1180);
  await a.press("id:rail-角色");
  await a.waitUntil(() => !window.state());
  await a.waitFor("id:characterCanvas");
  await a.waitFor("同学");
  expect(a.requests().length).toBe(0);
});
test("无右栏的紧凑窗口从角色卡进入同一画布，保留原定向关系列表", async () => {
  const data = JSON.stringify(fixture());
  const a = await open("../../App.tsx", {
    width: 730,
    height: 760,
    platform: "macos",
    storage: { "library.v1": data },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("素材");
  await a.press("角色卡");
  await a.press("沈川");
  await a.press("角色关系画布");
  await a.waitFor("id:relationLabel");
  await a.press("id:legacyActorCanvas");
  await a.waitFor("id:characterCanvas");
  await a.press(edge);
  await a.clear("id:actor-label");
  await a.type("id:actor-label", "同村");
  await a.press("id:actor-save");
  await a.press("id:actor-return");
  await a.waitFor("断开 · 同村 → 林知夏");
  expect(a.requests().length).toBe(0);
});
test("缩到紧凑模式再返回仍可保存未提交的双向关系，正文输入不干扰拖动", async () => {
  const lib = fixture();
  lib.books[0].cards[1].links = [{ to: 11, label: "邻居" }];
  const a = await desk(lib);
  await a.press(edge);
  await a.clear("id:actor-reverse");
  await a.type("id:actor-reverse", "同乡");
  await a.setViewport(780, 760);
  await a.wait(130);
  await a.setViewport(1440, 900);
  await a.waitFor("id:actor-reverse");
  expect(a.value("id:actor-reverse")).toBe("同乡");
  await a.press("id:actor-save");
  await a.type("id:draft", "回航");
  await a.drag(first, { x: 12, y: 34 });
  const b = (await read(a)).books[0];
  expect(b.cards[1].links?.[0].label).toBe("同乡");
  expect(b.cards[0].links?.[0].label).toBe("发小");
  expect(b.cards[0].canvasPosition?.x).toBeGreaterThan(160);
  expect(b.chapters[0].body.includes("回航")).toBe(true);
  expect(a.requests().length).toBe(0);
});
