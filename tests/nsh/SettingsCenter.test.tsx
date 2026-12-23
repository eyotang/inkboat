import { open, test, expect } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { positionPreferenceKey } from "../../src/core/writingPosition";
const options = {
  platform: "macos" as const,
  width: 1512,
  height: 875,
  network: {},
};
function source() {
  const book = initial();
  book.books[0].name = "渡口";
  book.books[0].chapters[0].body = "江上灯明。";
  Object.assign(book.preferences, {
    wordCountMode: "text",
    hiddenHome: ["首页"],
    quickPolish: false,
    theme: "light",
    paperTone: "green",
    skin: "竹影清风",
    autoBackup: false,
    copies: 6,
    fontSize: 18,
    lineHeight: 32,
    terms: "白鹭",
    daily: 2580,
    focusMode: true,
  });
  const raw = JSON.stringify(book);
  return {
    "library.v1": raw,
    "library.v1.backup": raw,
    "editor.local.font": "@song",
    [positionPreferenceKey]: "false",
  };
}
test("恢复默认可二次取消，确认只重置草稿，保存后保留书稿、非托管偏好和即时新增词", async () => {
  const storage = source();
  const a = await open("../../App.tsx", { ...options, storage });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-reset");
  await a.press("id:settings-reset-cancel");
  expect(a.accessibility("id:settings-autobackup")?.selected).toBe(false);
  await a.press("id:settings-reset");
  await a.press("id:settings-reset-confirm");
  expect(a.accessibility("id:settings-autobackup")?.selected).toBe(true);
  await a.press("id:settings-cancel");
  expect(a.storage()["library.v1"]).toBe(storage["library.v1"]);
  expect(a.storage()["editor.local.font"]).toBe("@song");
  await a.press("设置");
  await a.press("id:settings-reset");
  await a.press("id:settings-reset-confirm");
  await a.press("id:settings-sensitive");
  await a.type("id:lexiconWord", "潮汐");
  await a.press("id:lexiconAdd");
  await a.press("id:settings-overview");
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  const data = decode(a.storage()["library.v1"]),
    prefs = data.preferences;
  expect(data.books[0].chapters[0].body).toBe("江上灯明。");
  expect(prefs.quickPolish).toBe(true);
  expect(prefs.wordCountMode).toBe("all");
  expect(prefs.hiddenHome.length).toBe(0);
  expect(prefs.copies).toBe(20);
  expect(prefs.autoBackup).toBe(true);
  expect(prefs.fontSize).toBe(16);
  expect(prefs.skin).toBe("水墨云烟");
  expect(prefs.terms.includes("潮汐")).toBe(true);
  expect(prefs.terms.includes("白鹭")).toBe(true);
  expect(prefs.daily).toBe(2580);
  expect(prefs.focusMode).toBe(true);
  expect(a.storage()["editor.local.font"]).toBe(undefined);
  expect(a.storage()[positionPreferenceKey]).toBe("true");
});
test("从即时页关闭只丢弃草稿，回到原书架，快捷键不穿透", async () => {
  const a = await open("../../App.tsx", { ...options, storage: source() });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-autobackup");
  await a.keyboard.press("mod+k");
  await a.press("id:settings-sensitive");
  await a.type("id:lexiconWord", "北岸");
  await a.press("id:lexiconAdd");
  await a.waitFor("id:lexiconNotice");
  expect(a.layout("id:lexiconNotice")!.y).toBe(16);
  await a.press("id:settings-close");
  await a.waitFor("我的书架");
  await a.waitFor("已保存");
  const prefs = decode(a.storage()["library.v1"]).preferences;
  expect(prefs.terms.includes("北岸")).toBe(true);
  expect(prefs.autoBackup).toBe(false);
  await a.press("设置");
  await a.press("id:settings-autobackup");
  await a.keyboard.press("escape");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  expect(decode(a.storage()["library.v1"]).preferences.autoBackup).toBe(false);
});
test("存储空间只清理临时前缀，二次确认与取消、备份跳转不影响自定义设置", async () => {
  const storage = {
    ...source(),
    "ew-cache-list": "abc",
    "keep-ew-cache-list": "def",
    "ew-cache-提示": "abc",
  };
  const a = await open("../../App.tsx", { ...options, storage });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-shortcut-cache");
  await a.waitUntil(() => a.enabled("清理缓存"));
  await a.press("清理缓存");
  await a.press("id:settings-cache-cancel");
  expect(a.storage()["ew-cache-list"]).toBe("abc");
  await a.press("清理缓存");
  await a.press("清理");
  await a.waitFor("已清理 2 项临时缓存");
  expect(a.storage()["ew-cache-list"]).toBe(undefined);
  expect(a.storage()["keep-ew-cache-list"]).toBe("def");
  expect(a.storage()["library.v1"]).toBe(storage["library.v1"]);
  expect(a.storage()["library.v1.backup"]).toBe(storage["library.v1.backup"]);
  expect(a.storage()["editor.local.font"]).toBe("@song");
  await a.press("id:settings-cache-details");
  await a.waitFor("查看榜单缓存");
  await a.press("id:settings-cache-details");
  await a.press("前往保存与备份");
  await a.waitFor("id:settings-sync-content");
  expect(a.requests().length).toBe(0);
});
test("主库写入失败会回滚字体和位置，保留草稿并能再次保存", async () => {
  const a = await open("../SettingsFailureHarness.tsx", {
    ...options,
    storage: source(),
  });
  await a.waitFor("已保存");
  await a.waitFor("当前字体 @song，音效 1");
  await a.press("设置");
  await a.press("id:settings-sound");
  await a.press("id:settings-writing");
  await a.press("id:restoreWritingPosition");
  await a.press("id:settings-appearance");
  await a.press("id:settings-font-fang");
  await a.press("id:settings-save");
  await a.waitFor("设置保存失败，请检查存储空间后重试");
  const warning = a.layout("id:settingsNotice")!;
  expect(warning.y).toBe(16);
  expect(Math.abs(warning.x + warning.width / 2 - options.width / 2) < 1).toBe(true);
  expect(a.storage()["editor.local.font"]).toBe("@song");
  expect(a.storage()[positionPreferenceKey]).toBe("false");
  expect(decode(a.storage()["library.v1"]).preferences.tone).toBe(1);
  expect(a.accessibility("id:settings-font-fang")?.selected).toBe(true);
  await a.press("id:settings-save");
  await a.waitFor("当前字体 @fang，音效 0");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  expect(decode(a.storage()["library.v1"]).preferences.tone).toBe(0);
  expect(a.storage()["editor.local.font"]).toBe("@fang");
  expect(a.storage()[positionPreferenceKey]).toBe("true");
});
test("主库写入成功但安全副本失败，重试时必须补写副本", async () => {
  const a = await open("../SettingsFailureHarness.tsx", {
    ...options,
    storage: { ...source(), "test-mode": "copy" },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sound");
  await a.press("id:settings-save");
  await a.waitFor("设置已保存，安全副本写入失败，请检查存储空间");
  expect(a.storage()["library.v1"] === a.storage()["library.v1.backup"]).toBe(
    false,
  );
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  expect(a.storage()["library.v1.backup"]).toBe(a.storage()["library.v1"]);
  expect(decode(a.storage()["library.v1.backup"]).preferences.tone).toBe(0);
});
test("写作位置回滚写入失败，回到原值再保存也会重写磁盘", async () => {
  const a = await open("../SettingsFailureHarness.tsx", {
    ...options,
    storage: { ...source(), "test-mode": "position" },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sound");
  await a.press("id:settings-writing");
  await a.press("id:restoreWritingPosition");
  await a.press("id:settings-save");
  await a.waitFor("保存失败，写作位置开关未能恢复，请重新保存");
  expect(a.storage()[positionPreferenceKey]).toBe("true");
  await a.press("id:restoreWritingPosition");
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  expect(a.storage()[positionPreferenceKey]).toBe("false");
});
test("缓存确认范围之外新增的临时键不被清除", async () => {
  const a = await open("../SettingsFailureHarness.tsx", {
    ...options,
    storage: { ...source(), "test-late": "1", "ew-cache-known": "old" },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-cache");
  await a.waitUntil(() => a.enabled("清理缓存"));
  await a.press("清理缓存");
  await a.press("清理");
  await a.waitFor("已清理 1 项临时缓存");
  expect(a.storage()["ew-cache-late"]).toBe("new");
  expect(a.storage()["ew-cache-known"]).toBe(undefined);
});
test("正文字体预览不改写偏好，保存系统黑体后重开仍选中", async () => {
  const a = await open("../../App.tsx", { ...options, storage: source() });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-appearance");
  await a.waitFor("江上灯明，风吹一叶舟。");
  for (const id of ["fang", "wenkai", "system"]) {
    const button = "id:settings-font-" + id;
    await a.press(button);
    expect(a.accessibility(button)?.selected).toBe(true);
    expect(a.storage()["editor.local.font"]).toBe("@song");
  }
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  expect(!!a.storage()["editor.local.font"]).toBe(false);
  await a.waitFor("id:settingsSaved");
  expect(a.layout("id:settingsSaved")!.y).toBe(16);
  await a.press("设置");
  await a.press("id:settings-appearance");
  expect(a.accessibility("id:settings-font-system")?.selected).toBe(true);
});
test("弹窗内的词库提示随设置关闭移到书架，与保存反馈从顶部排列后消失", async () => {
  const a = await open("../../App.tsx", { ...options, storage: source() });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sensitive");
  await a.type("id:lexiconWord", "烟雨渡口");
  await a.press("id:lexiconAdd");
  await a.waitFor("id:lexiconNotice");
  expect(a.layout("id:lexiconNotice")!.y).toBe(16);
  await a.press("id:settings-overview");
  await a.press("id:settings-save");
  await a.waitFor("id:settingsSaved");
  const first = a.layout("id:settingsSaved")!;
  const second = a.layout("id:lexiconNotice")!;
  expect(first.y).toBe(16);
  expect(second.y).toBe(first.y + first.height + 8);
  await a.waitUntil(() => !a.shows("id:settingsSaved"));
  expect(a.shows("id:lexiconNotice")).toBe(false);
});
