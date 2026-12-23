import { test, expect, open } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
async function desk(width = 1440, long = false) {
  const data = initial(),
    b = data.books[0];
  b.chapters.push({ ...chapter(2), body: "另起一章" });
  b.chapters[0].body = "江南的小雨，天亮就停。\n".repeat(long ? 220 : 1);
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width,
    height: 900,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  return a;
}
test("原宽度规则、拖动、工具重开及窗口收窄时正文工具条可点击", async () => {
  const a = await desk(1600);
  await a.press("id:rail-角色");
  await a.waitFor("id:writingPanel");
  expect(a.layout("id:writingPanel")!.width).toBe(384);
  await a.drag("id:writingPanelResize", { x: -86, y: 0 });
  await a.wait(130);
  expect(a.layout("id:writingPanel")!.width).toBe(470);
  await a.press("id:rail-预览");
  expect(a.layout("id:writingPanel")!.width).toBe(520);
  await a.press("id:rail-时间线");
  expect(a.layout("id:writingPanel")!.width).toBe(560);
  await a.press("id:rail-词库");
  for (const w of [1600, 1540, 1440, 1370, 1216, 1100, 1010, 850]) {
    await a.setViewport(w, 780);
    const panel = a.layout("id:writingPanel")!;
    for (const id of [
      "role:button[历史]",
      "role:button[取词]",
      "role:button[画师]",
      "id:draft",
      "id:completionStatus",
      "id:inlineRate",
      "id:statusChapterCount",
    ]) {
      const rect = a.layout(id)!;
      if (!rect || rect.clipped || rect.x + rect.width > panel.x + 1)
        throw Error(w + " " + id + " " + JSON.stringify([rect, panel]));
    }
  }
  await a.setViewport(1600, 900);
  await a.wait(460);
  const storage = a.storage();
  const preferences = JSON.parse(storage["library.v1"]).preferences;
  expect(preferences.rightPanel).toBe("词库");
  expect(preferences.rightPanelWidth).toBe(560);
  const next = await open("../../App.tsx", {
    width: 1600,
    height: 900,
    platform: "macos",
    storage,
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("id:wordLibrarySearch");
  expect(next.layout("id:writingPanel")!.width).toBe(560);
  await next.press("id:rail-词库");
  expect(next.shows("id:writingPanel")).toBe(false);
});
test("手机阅读与正文滚动互相跟随，切章复位并保留形态和宽度", async () => {
  const a = await desk(1600, true);
  await a.press("id:rail-预览");
  await a.waitFor("id:phoneReader");
  await a.waitFor("id:formattedDraft");
  await a.waitFor("id:chapterThumb");
  await a.wait(180);
  const y = a.layout("id:chapterThumb")!.y;
  const debug = () =>
    JSON.stringify([
      a.layout("id:chapterThumb"),
      a.layout("id:phoneText"),
      a.texts().filter((t) => t.endsWith("%")),
    ]);
  const initial = debug();
  await a.scroll("id:draft", 1400);
  try {
    await a.waitUntil(() => a.layout("id:chapterThumb")!.y > y + 50);
  } catch {
    throw Error("first scroll " + initial + " → " + debug());
  }
  await a.wait(220);
  if (a.layout("id:chapterThumb")!.y <= y + 50)
    throw Error(initial + " → " + debug());
  try {
    await a.waitUntil(() => a.texts().some((t) => /^[1-9]\d*%$/.test(t)));
  } catch {
    throw Error("progress " + initial + " → " + debug());
  }
  const before = a.layout("id:chapterThumb")!.y;
  await a.scroll("id:phoneReader", 1100);
  try {
    await a.waitUntil(() => a.layout("id:chapterThumb")!.y > before + 30);
  } catch {
    throw Error("reverse scroll " + before + " → " + debug());
  }
  await a.press("id:chapter-1");
  await a.waitFor("另起一章");
  await a.waitFor("0%");
  await a.scroll("id:phoneStage", 720);
  await a.press("挖孔屏");
  await a.press("390");
  await a.wait(480);
  const prefs = JSON.parse(a.storage()["library.v1"]).preferences;
  expect(prefs.shape).toBe("挖孔屏");
  expect(prefs.phoneWidth).toBe(390);
  expect(a.requests().length).toBe(0);
});
test("多种参考资料可同时弹出，收回其中一个不会关闭另一个，离开书房全部释放", async () => {
  const a = await desk();
  const character = a.window("inkboat-角色"),
    timeline = a.window("inkboat-时间线");
  await a.press("id:rail-角色");
  await a.press("id:writingPopout");
  await a.waitUntil(() => !!character.state());
  expect(character.state()!.bounds.size.width).toBe(1180);
  await a.press("id:rail-时间线");
  await a.press("id:writingPopout");
  await a.waitUntil(() => !!timeline.state());
  expect(!!character.state()).toBe(true);
  await a.press("id:rail-角色");
  await a.waitUntil(() => !character.state());
  await a.waitFor("id:loreAdd");
  expect(!!timeline.state()).toBe(true);
  await a.press("书架");
  await a.waitUntil(() => !timeline.state());
  expect(a.requests().length).toBe(0);
});
