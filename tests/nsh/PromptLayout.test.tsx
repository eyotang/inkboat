import { test, expect, open } from "nsh/test";
import { initial } from "../../src/core/library";
const start = async (large = false) => {
  const lib = initial();
  lib.preferences.scale = 20 / 14;
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    network: {},
    storage: large ? { "library.v1": raw, "library.v1.backup": raw } : {},
  });
  await a.waitFor(large ? "已保存" : "尚未写入");
  await a.press("提示词管理");
  await a.waitFor("id:scene-editor-autocomplete");
  return a;
};
test("滚到底部展开建书与拆书分组，保留当前阅读位置", async () => {
  const a = await start();
  const first = () => a.layout("id:scene-editor-autocomplete")!.y;
  const before = first();
  await a.scroll("id:paletteDetailScroll", 2400);
  await a.wait(80);
  const top = first();
  expect(top < before - 500).toBe(true);
  for (const id of [
    "workflow-wizard",
    "workflow-writer",
    "breakdown",
    "distillation",
    "rank-report",
    "cover-prompt",
  ]) {
    expect(a.layout("id:scene-" + id)!.clipped).toBe(false);
    await a.press("id:scene-" + id);
    await a.wait(70);
    expect(Math.abs(first() - top) < 3).toBe(true);
    await a.press("id:scene-" + id);
    await a.wait(70);
  }
  expect(a.requests().length).toBe(0);
});
for (const large of [false, true])
  test(
    "提示词分组深浅色与六种窗口宽度，关闭恢复确认不改稿 · " +
      (large ? "20px" : "默认"),
    async () => {
      const a = await start(large);
      const before = a.storage()["library.v1"];
      const heading = a.layout("id:sceneGroup-写作台")!;
      if (!large) {
        expect(Math.abs(heading.x - (a.layout("id:homeRail")!.width + 44)) < 2).toBe(true);
        expect(Math.abs(heading.height - 592.5) < 10).toBe(true);
      } else expect(heading.height > 600).toBe(true);
      await a.press("id:scene-editor-autocomplete");
      await a.press("id:sceneReset");
      await a.keyboard.press("escape");
      await a.waitUntil(() => !a.shows("id:sceneResetConfirm"));
      expect(a.shows("id:scenePreview-nextBeat")).toBe(true);
      await a.press("id:scene-workflow-writer");
      for (const scheme of ["light", "dark"] as const) {
        await a.setColorScheme(scheme);
        for (const width of [430, 500, 720, 860, 1180, 1512]) {
          await a.setViewport(width, width > 720 ? 820 : 475);
          for (const id of [
            "sceneTools",
            "scene-workflow-writer",
            "scene-editor-autocomplete",
            "scenePreview-jsonSystem",
            "sceneReset",
            "sceneSkills",
          ]) {
            const box = a.layout("id:" + id)!;
            if (
              !box ||
              box.x < 0 ||
              box.x + box.width > width ||
              box.width < 20
            )
              throw Error(id + " at " + width + " " + JSON.stringify(box));
          }
        }
      }
      expect(a.storage()["library.v1"]).toBe(before);
      expect(a.requests().length).toBe(0);
    },
  );
