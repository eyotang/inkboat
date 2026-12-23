import { test, open, expect } from "nsh/test";
import { initial, typingEffects } from "../../src/core/library";

const opts = {
  width: 1216,
  height: 820,
  platform: "macos" as const,
  clock: {},
};
const draft = "id:draft";
test("五种原生打字动画随光标出现，播放完成后不再活动，关闭后保留偏好", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  app.clock!.pause();
  await app.type(draft, "新");
  await app.clock!.runFor(65);
  expect(app.count("id:typing-ripple")).toBe(1);
  expect(app.audio().filter((e) => e.command === "play").length).toBe(1);
  await app.clock!.runFor(1080);
  app.clock!.resume();
  for (const { value } of typingEffects)
    expect(app.count("id:typing-" + value)).toBe(0);
  let text = "新";
  for (const { value, label } of typingEffects) {
    await app.press("偏好");
    await app.press(label);
    expect(app.accessibility("role:button[" + label + "]")?.selected).toBe(
      true,
    );
    await app.press("完成");
    app.clock!.pause();
    await app.type(draft, "文");
    text += "文";
    await app.clock!.runFor(65);
    const effect = "id:typing-" + value;
    if (value !== "none") {
      expect(app.shows(effect)).toBe(true);
      const mark = app.layout(effect)!,
        editor = app.layout(draft)!;
      const x = mark.x + 80,
        y = mark.y + 124;
      expect(x > editor.x && x <= editor.x + editor.width).toBe(true);
      expect(y > editor.y && y <= editor.y + editor.height).toBe(true);
    }
    await app.clock!.runFor(1080);
    const idle = app.workCounts().commits;
    await app.clock!.runFor(300);
    expect(app.workCounts().commits).toBe(idle);
    app.clock!.resume();
    expect(app.count(effect)).toBe(0);
    await app.waitFor("已保存");
    expect(
      JSON.parse(app.storage()["library.v1"]).preferences.typingEffect,
    ).toBe(value);
    expect(app.value(draft)).toBe(text);
  }
  expect(app.requests().length).toBe(0);
});

test("打字动画受限，输入法组合、粘贴、光标移动与切章不会产生残影", async () => {
  const data = initial();
  data.preferences.typingEffect = "mist";
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  const mark = "id:typing-mist";
  app.clock!.pause();
  await app.compose(draft, "pinyin");
  await app.clock!.runFor(50);
  expect(app.count(mark)).toBe(0);
  await app.compose(draft, "");
  await app.paste(draft, { text: "初冬" });
  await app.clock!.runFor(50);
  expect(app.count(mark)).toBe(0);
  await app.keyboard.press("left");
  await app.clock!.runFor(60);
  expect(app.count(mark)).toBe(0);
  await app.keyboard.press("right");
  for (const text of "旧巷门前一阵风吹散层云") {
    await app.type(draft, text);
    await app.clock!.runFor(35);
  }
  await app.clock!.runFor(70);
  expect(app.count(mark)).toBe(8);
  await app.press("新建章节");
  expect(app.shows(mark)).toBe(false);
  expect(app.value(draft)).toBe("");
  await app.press("id:chapter-0");
  expect(app.shows(mark)).toBe(false);
  expect(app.value(draft)).toBe("初冬旧巷门前一阵风吹散层云");
  expect(app.requests().length).toBe(0);
});
test("系统减少动态效果时保留偏好并关闭绘制", async () => {
  const data = initial();
  data.preferences.typingEffect = "fire";
  const app = await open("../../App.tsx", {
    ...opts,
    reducedMotion: true,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  app.clock!.pause();
  await app.type(draft, "晨光");
  await app.clock!.runFor(100);
  expect(app.count("id:typing-fire")).toBe(0);
  await app.clock!.runFor(900);
  expect(JSON.parse(app.storage()["library.v1"]).preferences.typingEffect).toBe(
    "fire",
  );
  expect(app.value(draft)).toBe("晨光");
});
test("打字机模式滚动后特效跟随实际光标", async () => {
  const data = initial();
  data.preferences.typingEffect = "ripple";
  data.preferences.typewriter = 50;
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  const text = "晚风\n".repeat(25);
  await app.paste(draft, { text });
  await app.wait(100);
  app.clock!.pause();
  await app.type(draft, "近");
  await app.clock!.runFor(140);
  const view = app.layout("id:typewriter")!,
    thumb = app.layout("id:chapterThumb")!,
    mark = app.layout("id:typing-ripple")!;
  expect(!!mark).toBe(true);
  console.log("rich ripple", view, thumb, mark);
  expect(thumb.y > view.y + 4).toBe(true);
  expect(Math.abs(mark.y + 124 + 5 - view.y - view.height / 2) < 4).toBe(true);
});
