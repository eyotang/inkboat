import { test, open, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const options = { width: 1216, height: 780, platform: "macos" as const };
test("输入在章尾上滚到基准线，切换文稿归零并保留正文", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("字体");
  await app.press("纯文本输入");
  await app.press("完成");
  await app.press("偏好");
  await app.press("50%");
  await app.press("完成");
  await app.waitFor("id:typewriter");
  const lines = "一行\n".repeat(29);
  await app.type("id:draft", lines + "到此");
  await app.waitUntil(() => app.value("id:draft") === lines + "到此");
  await app.waitUntil(() => {
    const view = app.layout("id:typewriter")!,
      draft = app.layout("id:draft")!;
    return (
      draft.height > view.height &&
      Math.abs(draft.y + draft.height - view.y - view.height) < 2
    );
  });
  const viewport = app.layout("id:typewriter")!,
    input = app.layout("id:draft")!;
  console.log("baseline", viewport, input);
  expect(input.height > viewport.height).toBe(true);
  expect(input.y < viewport.y).toBe(true);
  expect(app.value("id:draft")).toBe(lines + "到此");
  await app.press("新建章节");
  await app.wait(120);
  expect(app.value("id:draft")).toBe("");
  expect(app.layout("id:chapterTitle")!.y).toBe(viewport.y + 40);
  expect(app.layout("id:draft")!.y).toBe(viewport.y + 98);
  await app.type("id:draft", "新章");
  await app.waitFor("已保存");
  const library = JSON.parse(app.storage()["library.v1"]);
  expect(library.preferences.typewriter).toBe(50);
  expect(library.books[0].chapters[0].body).toBe(lines + "到此");
  await app.press("偏好");
  await app.press("关闭");
  await app.press("完成");
  expect(app.shows("id:typewriter")).toBe(false);
  expect(app.value("id:draft")).toBe("新章");
});
test("设置和写作台同步输入偏好，重开后打字机可编辑", async () => {
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(initial()) },
  });
  await app.waitFor("已保存");
  await app.press("设置");
  await app.press("写作体验");
  await app.press("40%");
  await app.press("墨纹涟漪");
  await app.press("id:settings-save");
  await app.waitUntil(() => !app.shows("id:settings-save"));
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...options, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("id:typewriter");
  await next.type("id:draft", "初稿");
  await next.press("偏好");
  expect(next.accessibility("role:button[40%]")?.selected).toBe(true);
  expect(next.accessibility("role:button[墨纹涟漪]")?.selected).toBe(true);
  await next.press("完成");
  expect(next.value("id:draft")).toBe("初稿");
});
test("打字机富文本四档基准线跟随章末，已有加粗和段间距保留", async () => {
  for (const ratio of [40, 50, 60, 70] as const) {
    const data = initial(),
      c = data.books[0].chapters[0];
    data.preferences.typewriter = ratio;
    data.preferences.focusMode = true;
    c.body = "旧港\n".repeat(19) + "潮声";
    c.rich = {
      type: "doc",
      content: c.body
        .split("\n")
        .map((text) => ({
          type: "paragraph",
          content: [{ type: "text", text, marks: [{ type: "bold" }] }],
        })),
    };
    c.formatted = { body: c.body, doc: c.rich };
    const a = await open("../../App.tsx", {
      ...options,
      storage: { "library.v1": JSON.stringify(data) },
    });
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.waitFor("id:formattedDraft");
    await a.type("id:draft", "近");
    await a.wait(280);
    const view = a.layout("id:typewriter")!,
      focus = a.layout("id:focusParagraph")!;
    const delta = focus.y + focus.height - view.y - (view.height * ratio) / 100;
    console.log("baseline", ratio, delta, view, focus);
    expect(Math.abs(delta) < 2).toBe(true);
    await a.waitFor("已保存");
    const chapter = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
    expect(chapter.rich.content.length).toBe(20);
    expect(chapter.rich.content[19].content[0].marks[0].type).toBe("bold");
    expect(chapter.body).toBe(c.body + "近");
  }
}, 30000);
test("启用打字机按原位光标调整，向前移动及组词不强制拉回，关闭后不改原稿", async () => {
  const data = initial();
  data.preferences.focusMode = true;
  const c = data.books[0].chapters[0];
  c.body = "远山\n".repeat(18) + "近岸";
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.type("id:draft", "。");
  await a.wait(150);
  await a.press("偏好");
  await a.press("40%");
  await a.press("完成");
  await a.wait(250);
  const view = a.layout("id:typewriter")!;
  const bottom = () => {
    const r = a.layout("id:focusParagraph")!;
    return r.y + r.height - view.y;
  };
  console.log("activate", bottom(), view.height * 0.4);
  expect(Math.abs(bottom() - view.height * 0.4) < 2).toBe(true);
  await a.type("id:draft", "");
  for (let n = 0; n < 4; n++) await a.keyboard.press("left");
  await a.wait(120);
  const above = bottom();
  expect(above < view.height * 0.4 - 40).toBe(true);
  await a.compose("id:draft", "shan");
  await a.wait(160);
  expect(bottom()).toBe(above);
  expect(a.value("id:draft")).toBe(c.body + "。");
  await a.compose("id:draft", "");
  await a.keyboard.press("x");
  await a.wait(140);
  expect(bottom()).toBe(above);
  await a.press("偏好");
  await a.press("关闭");
  await a.press("完成");
  expect(a.shows("id:typewriter")).toBe(false);
  expect(a.value("id:draft")).toBe("远山\n".repeat(17) + "远山x\n近岸。");
});
