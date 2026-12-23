import { open, test, expect } from "nsh/test";
import { decode, initial } from "../../src/core/library";
import { positionPreferenceKey } from "../../src/core/writingPosition";

const options = { width: 1512, height: 875, platform: "macos" as const };
function storage(): Record<string, string> {
  const data = initial();
  data.books[0].name = "落潮以后";
  data.books[0].chapters[0].body = "渡船，回来！";
  data.preferences.quickPolish = true;
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function start(data = storage()) {
  const a = await open("../../App.tsx", { ...options, storage: data });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.waitFor("id:settings-writing");
  return a;
}
type App = Awaited<ReturnType<typeof start>>;
const prefs = (a: App) => decode(a.storage()["library.v1"]).preferences;
const selected = (a: App, id: string) =>
  a.accessibility("id:settings-" + id)?.selected;
async function save(a: App) {
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
}
async function cancel(a: App) {
  await a.press("id:settings-cancel");
  await a.waitUntil(() => !a.shows("id:settings-save"));
}

test("外观和写作体验共享设置草稿，切页保留，取消不改书库、音效或设备偏好", async () => {
  const a = await start(),
    initialRaw = a.storage()["library.v1"],
    sounds = a.audio().length;
  await a.press("id:settings-writing");
  await a.waitFor("id:settings-feedback");
  expect(a.layout("id:settings-feedback")!.width > 480).toBe(true);
  expect(a.layout("id:settings-feedback")!.y).toBe(
    a.layout("id:settings-challenge")!.y,
  );
  expect(selected(a, "tone-typewriter")).toBe(true);
  await a.press("id:settings-tone-none");
  await a.press("id:settings-effect-cheer");
  await a.press("id:settings-challenge-10");
  await a.press("id:settings-count-text");
  await a.press("id:settings-entities");
  await a.press("id:settings-polish");
  await a.press("id:restoreWritingPosition");
  await a.press("id:settings-menus");
  await a.press("id:settings-menu-我的作品");
  await a.press("id:settings-appearance");
  await a.press("id:settings-theme-dark");
  await a.press("id:settings-font-song");
  await a.press("id:settings-width-72");
  await a.press("id:settings-align-center");
  await a.press("id:settings-writing");
  expect(selected(a, "count-text")).toBe(true);
  expect(selected(a, "tone-none")).toBe(true);
  expect(selected(a, "effect-cheer")).toBe(true);
  expect(selected(a, "challenge-10")).toBe(true);
  expect(selected(a, "entities")).toBe(false);
  expect(selected(a, "polish")).toBe(false);
  expect(a.audio().length).toBe(sounds);
  await cancel(a);
  expect(a.storage()["library.v1"]).toBe(initialRaw);
  expect(a.storage()[positionPreferenceKey]).toBe(undefined);
  expect(a.storage()["editor.local.font"]).toBe(undefined);
  expect(a.audio().length).toBe(sounds);
  await a.press("设置");
  await a.press("id:settings-writing");
  expect(selected(a, "tone-typewriter")).toBe(true);
  expect(selected(a, "count-all")).toBe(true);
  expect(selected(a, "challenge-0")).toBe(true);
  await a.press("id:settings-appearance");
  expect(selected(a, "font-system")).toBe(true);
  expect(selected(a, "align-left")).toBe(true);
  expect(selected(a, "width-60")).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("三处同时保存，主题、字体、统计与写作辅助冷启后一致；隐藏首页仍可打开设置", async () => {
  const a = await start();
  await a.press("id:settings-menus");
  expect(a.shows("id:settings-menu-设置")).toBe(false);
  expect(a.shows("id:settings-menu-首页")).toBe(true);
  await a.press("id:settings-menu-首页");
  await a.press("id:settings-menu-听书");
  await a.press("id:settings-writing-menu-1");
  await a.press("id:settings-writing");
  await a.press("id:settings-count-text");
  await a.press("id:settings-challenge-60");
  await a.press("id:settings-polish");
  await a.press("id:settings-entities");
  await a.press("id:settings-effect-splash");
  await a.press("id:settings-appearance");
  await a.press("id:settings-theme-green");
  await a.press("id:settings-font-fang");
  await a.press("id:settings-width-52");
  await a.press("id:settings-align-justify");
  expect(a.storage()["editor.local.font"]).toBe(undefined);
  await save(a);
  const pref = prefs(a);
  expect(pref.alignMode).toBe("justify");
  expect(pref.contentWidth).toBe(52);
  expect(pref.theme).toBe("light");
  expect(pref.paperTone).toBe("green");
  expect(pref.hiddenHome.join(",")).toBe("首页,听书");
  expect(pref.hiddenMenus).toBe(2);
  expect(pref.wordCountMode).toBe("text");
  expect(pref.challenge).toBe(60);
  expect(pref.typingEffect).toBe("splash");
  expect(pref.entityHighlightEnabled).toBe(false);
  expect(pref.quickPolish).toBe(false);
  expect(a.storage()["editor.local.font"]).toBe("@fang");
  expect(a.storage()["library.v1"].includes("@fang")).toBe(false);
  expect(decode(a.storage()["library.v1"]).books[0].chapters[0].body).toBe(
    "渡船，回来！",
  );
  const b = await start(a.storage());
  await b.press("id:settings-appearance");
  expect(selected(b, "theme-green")).toBe(true);
  expect(selected(b, "font-fang")).toBe(true);
  expect(selected(b, "align-justify")).toBe(true);
  await b.press("id:settings-writing");
  expect(selected(b, "count-text")).toBe(true);
  expect(selected(b, "challenge-60")).toBe(true);
  await b.press("id:settings-menus");
  expect(selected(b, "menu-首页")).toBe(false);
  expect(selected(b, "menu-听书")).toBe(false);
  await b.press("id:settings-reset-menus");
  expect(selected(b, "menu-首页")).toBe(true);
  expect(selected(b, "writing-menu-1")).toBe(true);
  await save(b);
  expect(prefs(b).hiddenHome.length).toBe(0);
  expect(prefs(b).hiddenMenus).toBe(0);
  expect(a.requests().length + b.requests().length).toBe(0);
});

test("界面与正文字号分别调节，行距按正文计算，默认按钮只复位界面", async () => {
  const a = await start();
  await a.press("id:settings-appearance");
  expect(a.enabled("id:settings-ui-default")).toBe(false);
  const ui = a.layout("id:settings-uiFontSize")!;
  expect(ui.width > 200).toBe(true);
  await a.drag("label:界面文字大小", { x: ui.width });
  await a.waitFor("20px");
  expect(prefs(a).fontSize).toBe(16);
  await a.press("id:settings-ui-default");
  await a.waitFor("14px");
  await a.drag("label:界面文字大小", { x: -ui.width });
  await a.waitFor("12px");
  await a.scroll("id:settings-scroll", 900);
  const font = a.layout("id:settings-fontSize")!,
    line = a.layout("id:settings-lineRatio")!;
  await a.drag("label:正文字号", { x: font.width });
  await a.waitFor("22px");
  await a.drag("label:行距", { x: line.width });
  await a.waitFor("2.20");
  expect(prefs(a).lineHeight).toBe(29);
  await save(a);
  expect(prefs(a).scale).toBe(12 / 14);
  expect(prefs(a).fontSize).toBe(22);
  expect(prefs(a).lineHeight).toBe(Math.round(22 * 2.2));
  expect(a.requests().length).toBe(0);
});

test("窄屏控件重排，导入字体单独确认，取消导入仍保留外观草稿", async () => {
  const a = await start();
  await a.setViewport(510, 625);
  await a.press("id:settings-writing");
  expect(
    a.layout("id:settings-challenge")!.y > a.layout("id:settings-feedback")!.y,
  ).toBe(true);
  await a.press("id:settings-appearance");
  await a.press("id:settings-font-wenkai");
  await a.press("id:settings-font-add");
  await a.waitFor("id:settings-font-picker");
  expect(a.enabled("id:settings-font-confirm")).toBe(false);
  await a.type("id:settings-font-name", "合成字体");
  expect(a.enabled("id:settings-font-confirm")).toBe(false);
  await a.press("id:settings-font-picker");
  await a.waitFor("无文件目录，无法保留本机字体");
  await a.keyboard.press("escape");
  await a.waitUntil(() => !a.shows("id:settings-font-picker"));
  expect(selected(a, "font-wenkai")).toBe(true);
  expect(a.storage()["editor.local.font"]).toBe(undefined);
  await a.press("id:settings-font-add");
  expect(a.value("id:settings-font-name")).toBe("");
  await a.press("id:settings-font-cancel");
  await save(a);
  expect(a.storage()["editor.local.font"]).toBe("@wenkai");
  expect(a.requests().length).toBe(0);
});

test("字体导入校验文件，确认后只入库，同一文件更新名称，保存设置后再切换正文", async () => {
  const a = await open("../CenterFontHarness.tsx", {
    ...options,
    storage: storage(),
  });
  await a.waitFor("已保存");
  const list = (): Array<{ id: string; label: string }> =>
    JSON.parse(a.storage()["editor.local.fonts"] ?? "[]");
  const add = async () => {
    await a.press("id:settings-font-add");
    await a.waitFor("id:settings-font-picker");
    await a.press("id:settings-font-picker");
  };
  await a.press("设置");
  await a.press("id:settings-appearance");
  await add();
  await a.waitFor("请选择有效的 TTF 或 OTF 字体文件，大小须在 50 MB 以内");
  expect(a.enabled("id:settings-font-confirm")).toBe(false);
  await a.press("id:settings-font-picker");
  await a.waitFor("请选择有效的 TTF 或 OTF 字体文件，大小须在 50 MB 以内");
  expect(a.enabled("id:settings-font-confirm")).toBe(false);
  await a.press("id:settings-font-picker");
  await a.waitFor("错误文件头.ttf");
  await a.press("id:settings-font-confirm");
  await a.waitFor("文件不是有效的 TTF 或 OTF 字体");
  expect(list().length).toBe(0);
  await a.press("id:settings-font-picker");
  await a.waitFor("请选择有效的 TTF 或 OTF 字体文件，大小须在 50 MB 以内");
  expect(a.value("id:settings-font-name")).toBe("错误文件头");
  await a.press("id:settings-font-picker");
  await a.waitFor("海风.ttf");
  expect(a.value("id:settings-font-name")).toBe("海风");
  expect(list().length).toBe(0);
  await a.type("id:settings-font-name", "手写体");
  await a.press("id:settings-font-confirm");
  await a.waitFor("海风手写体");
  await a.waitFor("字体已导入");
  expect(list().length).toBe(1);
  expect(list()[0].label).toBe("海风手写体");
  const id = list()[0].id;
  expect(id.length).toBe(64);
  await cancel(a);
  expect(a.shows("应用字体 · 系统")).toBe(true);
  expect(a.storage()["editor.local.font"]).toBe(undefined);
  expect(list().length).toBe(1);
  await a.press("设置");
  await a.press("id:settings-appearance");
  await a.waitFor("id:settings-font-imported");
  await add();
  await a.waitFor("同一文件.otf");
  await a.clear("id:settings-font-name");
  expect(a.enabled("id:settings-font-confirm")).toBe(false);
  await a.type("id:settings-font-name", "旧港手记");
  await a.press("id:settings-font-confirm");
  await a.waitFor("旧港手记");
  await a.waitFor("字体名称已更新");
  expect(list().length).toBe(1);
  expect(list()[0].label).toBe("旧港手记");
  expect(list()[0].id).toBe(id);
  expect(a.storage()["editor.local.font"]).toBe(undefined);
  await a.press("id:settings-font-song");
  await a.press("id:settings-font-imported");
  await a.press("旧港手记");
  await save(a);
  expect(a.storage()["editor.local.font"]).toBe(id);
  await a.waitFor("应用字体 · 海风合成体");
  expect(a.requests().length).toBe(0);
});
test("设置中心的半档行距经重开、改字号与手机预览保持原倍数", async () => {
  const a = await start();
  await a.press("id:settings-appearance");
  await a.scroll("id:settings-scroll", 900);
  const size = a.layout("id:settings-fontSize")!;
  await a.drag("label:正文字号", { x: -size.width });
  await a.waitFor("14px");
  const line = a.layout("id:settings-lineRatio")!;
  await a.drag("label:行距", { x: -(line.width - 20) / 16 });
  console.log(
    "line ratio",
    a.texts().filter((t) => /^\d\.\d\d$/.test(t)),
  );
  await a.waitFor("1.75");
  await a.press("id:settings-width-72");
  await a.press("id:settings-align-justify");
  await save(a);
  expect(prefs(a).lineHeight).toBe(25);
  const n = await start(a.storage());
  await n.press("id:settings-appearance");
  await n.scroll("id:settings-scroll", 900);
  console.log(
    "reopened",
    n.texts().filter((t) => /^\d\.\d\d$/.test(t)),
  );
  expect(n.shows("1.75")).toBe(true);
  expect(selected(n, "width-72")).toBe(true);
  expect(selected(n, "align-justify")).toBe(true);
  await cancel(n);
  await n.press("继续写作");
  await n.press("字体");
  await n.press("字号增大");
  await n.press("完成");
  await n.waitFor("已保存");
  expect(prefs(n).fontSize).toBe(15);
  expect(prefs(n).lineHeight).toBe(26);
  await n.press("id:rail-预览");
  await n.waitFor("id:phoneParagraph-0");
  const box = n.layout("id:phoneParagraph-0")!;
  console.log("phone", box);
  expect(Math.abs(box.height - 26.25) < 1).toBe(true);
});
