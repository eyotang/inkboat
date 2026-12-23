import { test, expect, open } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

const opts = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  network: {},
};
async function launch(body: string, typewriter = false) {
  const data = initial();
  data.preferences.focusMode = true;
  if (typewriter) data.preferences.typewriter = 50;
  data.books[0].chapters[0].body = body;
  data.books[0].chapters.push({ ...chapter(2), body: "后记" });
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.waitFor("id:focusParagraph");
  return app;
}

test("背景随按钮定位，四个主题独立于换肤，虚线和专注设置随书库重开", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  expect(a.shows("id:focusParagraph")).toBe(false);
  const button = a.layout("role:button[背景]")!;
  await a.press("背景");
  await a.waitFor("id:writingThemeMenu");
  const menu = a.layout("id:writingThemeMenu")!;
  expect(
    Math.abs(menu.x + menu.width / 2 - button.x - button.width / 2) < 2,
  ).toBe(true);
  expect(Math.abs(menu.y - button.y - button.height - 12) < 2).toBe(true);
  for (const label of ["无界通透版", "森系护眼版", "古韵信笺版", "暗夜水墨版"])
    expect(a.layout(label)?.clipped).toBe(false);
  expect(a.shows("个性换肤")).toBe(false);
  await a.press("森系护眼版");
  await a.press("背景");
  expect(a.accessibility("role:button[森系护眼版]")?.selected).toBe(true);
  await a.press("暗夜水墨版");
  await a.press("字体");
  await a.press("虚线");
  expect(a.accessibility("id:ruler-dashed")?.selected).toBe(true);
  await a.press("完成");
  expect(a.shows("id:paperGrid")).toBe(true);
  await a.press("偏好");
  await a.press("专注模式");
  await a.press("完成");
  await a.waitFor("id:focusParagraph");
  await a.waitFor("已保存");
  const p = JSON.parse(a.storage()["library.v1"]).preferences;
  expect(p.theme).toBe("dark");
  expect(p.paperTone).toBe("green");
  expect(p.skin).toBe("水墨云烟");
  expect(p.grid).toBe(true);
  expect(p.rulerStyle).toBe("dashed");
  expect(p.focusMode).toBe(true);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.waitFor("id:focusParagraph");
  await b.press("字体");
  expect(b.accessibility("id:ruler-dashed")?.selected).toBe(true);
  await b.press("实线");
  expect(b.accessibility("id:ruler-solid")?.selected).toBe(true);
  await b.press("id:ruler-none");
  await b.press("完成");
  expect(b.shows("id:paperGrid")).toBe(false);
  await b.press("偏好");
  await b.press("专注模式");
  await b.press("个性换肤");
  await b.waitFor("竹影清风");
  await b.press("竹影清风");
  expect(b.shows("id:focusParagraph")).toBe(false);
  expect(b.requests().length).toBe(0);
});

test("富文本焦点以自然段为单位，折行、切章及选区移动不写入正文或历史", async () => {
  const body = "潮汐初至，".repeat(17) + "\n船灯";
  const a = await launch(body);
  expect(a.shows("id:formattedDraft")).toBe(true);
  await a.type("id:draft", "。");
  await a.waitUntil(() => a.layout("id:focusParagraph")!.height === 29);
  const last = a.layout("id:focusParagraph")!;
  for (let i = 0; i < 4; i++) await a.keyboard.press("left");
  await a.waitUntil(() => a.layout("id:focusParagraph")!.height > 29);
  const first = a.layout("id:focusParagraph")!;
  expect(first.width).toBe(3);
  expect(first.height > 29).toBe(true);
  expect(last.y >= first.y + first.height).toBe(true);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(body);
  await a.press("id:chapter-1");
  await a.waitFor("id:focusParagraph");
  expect(a.layout("id:focusParagraph")!.y).toBe(a.layout("id:draft")!.y);
  await a.waitFor("已保存");
  const c = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(c.body).toBe(body);
  expect(c.formatted).toBe(null);
  expect(c.rich).toBe(null);
});

test("普通输入按整段聚焦，长段与短段不会沿用对方高度", async () => {
  const a = await launch("");
  const first = a.layout("id:focusParagraph")!;
  await a.paste("id:draft", { text: "海风乍起，".repeat(20) });
  await a.waitUntil(() => a.layout("id:focusParagraph")!.height > first.height);
  expect(a.layout("id:focusParagraph")!.y).toBe(first.y);
  expect(a.layout("id:focusParagraph")!.height > first.height).toBe(true);
  await a.type("id:draft", "\n短句");
  await a.waitUntil(
    () => a.layout("id:focusParagraph")!.height === first.height,
  );
  expect(a.layout("id:focusParagraph")!.y > first.y).toBe(true);
});

test("打字机滚动时专注段与正文同步，网格留在可视区", async () => {
  const a = await launch("", true);
  await a.press("字体");
  await a.press("实线");
  await a.press("完成");
  await a.waitFor("id:typewriter");
  const view = a.layout("id:typewriter")!,
    grid = a.layout("id:paperGrid")!;
  expect(grid.y).toBe(view.y);
  expect(grid.height).toBe(view.height);
  const body = "夜航\n".repeat(28);
  await a.paste("id:draft", { text: body });
  await a.wait(90);
  await a.type("id:draft", "归港");
  await a.waitUntil(() => !a.shows("id:chapterTitle"));
  await a.wait(140);
  const focused = a.layout("id:focusParagraph")!,
    draft = a.layout("id:chapterThumb")!;
  console.log("rich focus", view, focused, draft);
  expect(
    Math.abs(focused.y + focused.height - view.y - view.height / 2) < 2,
  ).toBe(true);
  await a.wheel("id:draft", { y: -47 });
  await a.wait(100);
  const moved = a.layout("id:focusParagraph")!,
    next = a.layout("id:chapterThumb")!;
  expect(moved.y > focused.y).toBe(true);
  expect(Math.abs(moved.y - focused.y - 47) < 2).toBe(true);
  expect(next.y < draft.y).toBe(true);
  expect(a.layout("id:paperGrid")!.y).toBe(grid.y);
  await a.waitFor("已保存");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].body).toBe(
    body + "归港",
  );
});

test("字体下拉、加粗和带透明度的颜色只影响显示，滑块调节和重置可重开", async () => {
  const a = await launch("渔火\n晚归");
  await a.press("字体");
  const menu = a.layout("id:writingPopover")!,
    font = a.layout("role:button[字体]")!;
  expect(menu.width).toBe(320);
  expect(Math.abs(menu.x - font.x) < 2).toBe(true);
  expect(Math.abs(menu.height - 452) < 7).toBe(true);
  await a.press("选择字体");
  for (const label of [
    "恢复系统字体",
    "霞鹜文楷",
    "楷体",
    "宋体",
    "黑体",
    "Arial",
    "Times",
    "导入本机字体",
  ])
    expect(a.layout("role:button[" + label + "]")?.clipped).toBe(false);
  await a.press("宋体");
  await a.waitFor("正文字体 · Songti SC");
  expect(a.storage()["editor.local.font"]).toBe("@song");
  await a.press("字体加粗");
  expect(a.accessibility("id:writingFontBold")?.selected).toBe(true);
  await a.press("字体颜色");
  await a.press("id:swatch-52634f");
  await a.drag("透明度", { x: -120, y: 0 });
  await a.press("确定");
  await a.press("字号增大");
  await a.waitFor("字号 · 17");
  await a.press("行高增大");
  await a.waitFor("行高 · 1.9");
  await a.drag("宽度", { x: 55, y: 0 });
  await a.press("虚线");
  await a.press("首行缩进");
  await a.press("完成");
  expect(a.enabled("id:draft-undo")).toBe(false);
  await a.waitFor("已保存");
  const lib = JSON.parse(a.storage()["library.v1"]),
    prefs = lib.preferences;
  expect(prefs.fontBold).toBe(true);
  expect(/^#52634f[0-9a-f]{2}$/i.test(prefs.fontColor)).toBe(true);
  expect(prefs.fontSize).toBe(17);
  expect(prefs.lineHeight).toBe(32);
  expect(prefs.contentWidth > 70).toBe(true);
  expect(prefs.rulerStyle).toBe("dashed");
  expect(prefs.firstLineIndent).toBe(false);
  expect(lib.books[0].chapters[0].formatted).toBe(null);
  expect(lib.books[0].chapters[0].history).toEqual([]);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("字体");
  await b.waitFor("正文字体 · Songti SC");
  expect(b.accessibility("id:writingFontBold")?.selected).toBe(true);
  await b.press("重置为默认");
  await b.waitFor("正文字体 · 系统");
  await b.press("完成");
  await b.waitFor("已保存");
  const next = JSON.parse(b.storage()["library.v1"]).preferences;
  for (const key of [
    "fontBold",
    "fontColor",
    "fontSize",
    "lineHeight",
    "firstLineIndent",
    "contentWidth",
    "grid",
    "rulerStyle",
  ] as const)
    expect(next[key]).toBe(initial().preferences[key]);
  expect(b.value("id:draft")).toBe("渔火\n晚归");
});

test("字体面板重置砚舟写作偏好，保留主题、目标、侧栏和正文", async () => {
  const d = initial(),
    c = d.books[0].chapters[0];
  c.body = "初春\n柳条拂过堤岸。";
  Object.assign(d.preferences, {
    fontSize: 14,
    lineHeight: 25,
    fontLineHeight: 1.75,
    alignMode: "justify",
    fontBold: true,
    fontColor: "#563322",
    contentWidth: 72,
    firstLineIndent: false,
    paragraphGap: false,
    grid: true,
    rulerStyle: "solid",
    entityHighlightEnabled: false,
    quickPolish: false,
    tone: 0,
    typingEffect: "none",
    challenge: 300,
    typewriter: 70,
    focusMode: true,
    phoneWidth: 320,
    shape: "灵动岛",
    theme: "light",
    paperTone: "green",
    daily: 4600,
    rightPanelWidth: 410,
  });
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("字体");
  await a.press("行高增大");
  await a.waitFor("行高 · 1.8");
  await a.waitFor("已保存");
  expect(JSON.parse(a.storage()["library.v1"]).preferences.fontLineHeight).toBe(
    1.8,
  );
  await a.press("重置为默认");
  await a.press("完成");
  await a.waitFor("已保存");
  const stored = JSON.parse(a.storage()["library.v1"]),
    p = stored.preferences;
  const defaults = initial().preferences;
  for (const key of [
    "fontSize",
    "lineHeight",
    "fontLineHeight",
    "contentWidth",
    "fontColor",
    "fontBold",
    "firstLineIndent",
    "paragraphGap",
    "grid",
    "rulerStyle",
    "alignMode",
    "entityHighlightEnabled",
    "quickPolish",
    "tone",
    "typingEffect",
    "challenge",
    "typewriter",
    "focusMode",
    "phoneWidth",
    "shape",
  ] as const)
    expect(p[key]).toBe(defaults[key]);
  for (const key of ["daily", "theme", "paperTone", "rightPanelWidth"] as const)
    expect(p[key]).toBe(d.preferences[key]);
  expect(stored.books[0].chapters[0].body).toBe(c.body);
  expect(stored.books[0].chapters[0].history).toEqual([]);
  expect(a.shows("id:paperGrid")).toBe(false);
  expect(a.shows("id:typewriter")).toBe(false);
});
