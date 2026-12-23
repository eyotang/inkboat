import { open, expect, test } from "nsh/test";
import { initial } from "../../src/core/library";
import { skins } from "../../src/core/skin";
const options = {
  width: 1512,
  height: 875,
  platform: "macos" as const,
  network: {},
};
const pixel = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  ),
  (v) => v.charCodeAt(0),
);
test("首页逐张试用皮肤，恢复水墨时保留滚动位置，可以直接切换主题", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("暂无作品");
  await a.press("id:个性换肤");
  await a.waitFor("id:skinPicker");
  expect(a.layout("id:skinPicker")!.width).toBe(340);
  expect(a.layout("id:skinChoices")!.height).toBe(400);
  for (const [i, name] of skins.entries()) {
    if (i === 5) await a.scroll("id:skinChoices", 450);
    const id = "id:skin-" + name;
    await a.press(id);
    expect(a.accessibility(id)?.selected).toBe(true);
    expect(a.shows("id:skinPicker")).toBe(true);
  }
  const row = a.layout("id:skin-魔丸");
  await a.press("恢复默认");
  expect(a.layout("id:skin-魔丸")).toEqual(row);
  await a.press("id:切换主题");
  expect(a.shows("id:skinPicker")).toBe(false);
  await a.press("id:palette-yellow");
  await a.waitFor("已保存");
  const prefs = JSON.parse(a.storage()["library.v1"]).preferences;
  expect(prefs.skin).toBe("水墨云烟");
  expect(prefs.paperTone).toBe("yellow");
  await a.press("id:个性换肤");
  await a.press("id:个性换肤");
  expect(a.shows("id:skinPicker")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("自定义背景独立于书库，取消、错误和超限不替换，重开、进书房和恢复默认", async () => {
  const data = initial();
  data.books[0].name = "灯火";
  const a = await open("../SkinHarness.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("id:个性换肤");
  a.onPick(() => [{ name: "local.png", data: pixel }]);
  await a.press("id:customSkinPick");
  await a.waitFor("自定义背景已应用");
  await a.waitFor("id:customWallpaper");
  expect(a.picks()[0].maxSize).toBe(10485760);
  await a.waitFor("已保存");
  const raw = a.storage()["library.v1"];
  expect(raw.includes("data:image/")).toBe(false);
  expect(JSON.parse(raw).preferences.skin).toBe("自定义背景");
  a.onPick(() => [{ name: "过大.jpg", data: new Uint8Array(10485761) }]);
  await a.press("id:customSkinPick");
  await a.waitFor("图片不能超过 10MB");
  expect(a.shows("id:customWallpaper")).toBe(true);
  a.onPick(() => null);
  await a.press("id:customSkinPick");
  a.onPick(() => [{ name: "损坏.png", data: new Uint8Array(40) }]);
  await a.press("id:customSkinPick");
  await a.waitFor("背景图片读取或保存失败，请选择 PNG、JPEG 或 WebP");
  expect(a.shows("id:customWallpaper")).toBe(true);
  expect(a.storage()["library.v1"]).toBe(raw);
  const b = await open("../SkinHarness.tsx", {
    ...options,
    storage: a.storage(),
  });
  await b.waitFor("id:customWallpaper");
  await b.press("继续写作");
  await b.waitFor("id:draft");
  expect(b.shows("id:customWallpaper")).toBe(true);
  await b.press("书架");
  await b.press("id:个性换肤");
  await b.press("恢复默认");
  await b.waitFor("id:stockWallpaper");
  await b.waitFor("已保存");
  expect(b.storage()["appearance.customSkin"]).toBe(undefined);
  expect(JSON.parse(b.storage()["library.v1"]).preferences.skin).toBe(
    "水墨云烟",
  );
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("不存在的本地图片可退回默认，读取出错保留所选项，旧版内嵌图不丢失", async () => {
  const data = initial();
  data.preferences.skin = "自定义背景";
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw },
  });
  await a.waitFor("id:stockWallpaper");
  await a.wait(800);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.skin).toBe(
    "水墨云烟",
  );
  const b = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "appearance.customSkin": "bad" },
  });
  await b.waitFor("已保存");
  await b.press("id:个性换肤");
  await b.waitFor("自定义背景读取失败，暂用默认背景");
  expect(JSON.parse(b.storage()["library.v1"]).preferences.skin).toBe(
    "自定义背景",
  );
  data.preferences.paper =
    "data:image/png;base64," + btoa(String.fromCharCode(...pixel));
  const c = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await c.waitFor("已保存");
  await c.press("id:个性换肤");
  expect(c.accessibility("id:skin-水墨云烟")?.selected).toBe(false);
  await c.press("id:skin-竹影清风");
  await c.waitFor("已保存");
  expect(JSON.parse(c.storage()["library.v1"]).preferences.paper).toBe(
    data.preferences.paper,
  );
});
test("书房的换肤入口显示提示，移除编辑纸张不移除本机背景", async () => {
  const data = initial();
  data.books[0].chapters[0].body = "渡口";
  data.preferences.paper =
    "data:image/png;base64," + btoa(String.fromCharCode(...pixel));
  const a = await open("../SkinHarness.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:paperImage");
  await a.press("偏好");
  await a.press("个性换肤");
  a.onPick(() => [{ name: "local.png", data: pixel }]);
  await a.press("id:customSkinPick");
  await a.waitFor("自定义背景已应用");
  expect(a.layout("id:customSkinNotice")?.y).toBe(16);
  await a.keyboard.press("escape");
  expect(a.shows("id:customWallpaper")).toBe(true);
  expect(a.shows("id:paperImage")).toBe(true);
  await a.press("工具");
  await a.press("移除背景");
  await a.press("工具");
  await a.waitFor("已保存");
  expect(a.shows("id:paperImage")).toBe(false);
  expect(a.shows("id:customWallpaper")).toBe(true);
  expect(a.value("id:draft")).toBe("渡口");
  const prefs = JSON.parse(a.storage()["library.v1"]).preferences;
  expect(prefs.paper).toBe("");
  expect(prefs.skin).toBe("自定义背景");
  expect(a.requests().length).toBe(0);
});
