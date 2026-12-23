import { test, expect, open } from "nsh/test";
import { initial } from "../../src/core/library";
test("界面字号只调整控件，正文行高、段间距和网格独立", async () => {
  for (const size of [12, 13, 14, 15, 16, 17, 18, 19, 20]) {
    const d = initial(),
      c = d.books[0].chapters[0];
    Object.assign(d.preferences, {
      scale: size / 14,
      focusMode: true,
      grid: true,
      rulerStyle: "solid",
    });
    c.body = "林间\n松声\n旧径\n一场雨后，积水映出云影。";
    c.bookmark = c.body.indexOf("一场");
    const raw = JSON.stringify(d);
    const a = await open("../../App.tsx", {
      width: 1512,
      height: 875,
      platform: "macos",
      storage: { "library.v1": raw, "library.v1.backup": raw },
      network: {},
    });
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.waitFor("id:formattedDraft");
    await a.press("回到本章标记");
    await a.wait(260);
    const grid = a.layout("id:paperGrid")!,
      focus = a.layout("id:focusParagraph")!,
      title = a.layout("id:chapterTitle")!;
    console.log(
      "scale",
      size,
      focus.y - grid.y,
      focus.height,
      title.height,
      grid.width,
    );
    expect(focus.y - grid.y).toBe(98 + 6 * 29);
    expect(focus.height).toBe(29);
    expect(title.height).toBe(28);
    await a.press("字体");
    await a.press("纯文本输入");
    await a.press("完成");
    await a.press("回到本章标记");
    await a.wait(230);

    const plain = a.layout("id:focusParagraph")!;
    console.log("plain", size, plain.y - grid.y, plain.height);
    expect(plain.height).toBe(29);
    expect(plain.y - grid.y).toBe(98 + 3 * 29);
    expect(a.value("id:draft")).toBe(c.body);
  }
}, 30000);
test("最大界面字号时底栏随编辑区宽度切换文字和图标，操作不重叠", async () => {
  const d = initial();
  d.preferences.scale = 20 / 14;
  d.books[0].chapters[0].body = "潮起潮落。".repeat(220);
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  for (const width of [1512, 1280, 1100, 850, 1720]) {
    await a.setViewport(width, 875);
    await a.wait(130);
    const bar = a.layout("id:writingStatus")!;
    let x = bar.x;
    for (const id of [
      "completionStatus",
      "inlineListen",
      "inlineRate",
      "writingPlanEntry",
      "sensitiveStatus",
      "statusWordCount",
    ]) {
      const box = a.layout("id:" + id)!;
      console.log(width, id, box.x, box.width, box.clipped);
      expect(box.clipped).toBe(false);
      expect(box.x >= x && box.x + box.width <= bar.x + bar.width + 1).toBe(
        true,
      );
      x = box.x + box.width;
    }
  }
});
