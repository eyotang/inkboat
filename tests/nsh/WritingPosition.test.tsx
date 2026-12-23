import { open, test, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";
import {
  positionStorageKey,
  positionPreferenceKey,
  type WritingPositionTable,
} from "../../src/core/writingPosition";
const options = {
  width: 1440,
  height: 900,
  platform: "macos" as const,
  clock: {},
};
function fixture(data = initial()) {
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
type App = Awaited<ReturnType<typeof open>>;
async function start(storage: Record<string, string>) {
  const a = await open("../../App.tsx", { ...options, storage });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.wait(90);
  return a;
}
const rows = (a: App) =>
  Object.values(
    JSON.parse(a.storage()[positionStorageKey] ?? "{}") as WritingPositionTable,
  );
const current = (a: App) => a.value("id:draft");
const read = (a: App) => JSON.parse(a.storage()["library.v1"]);
test("切章记住不同光标，重开回到上次章节。位置独立于书签、导出和正文历史", async () => {
  const d = initial(),
    b = d.books[0];
  b.chapters[0].body = "落潮的港口";
  b.chapters[0].bookmark = 4;
  b.chapters.push({ ...chapter(2), body: "点灯", bookmark: 1 });
  const a = await start(fixture(d));
  await a.type("id:draft", "。");
  await a.press("回到本章标记");
  await a.press("id:chapter-1");
  await a.wait(100);
  await a.type("id:draft", "。");
  await a.press("回到本章标记");
  await a.keyboard.press("z");
  expect(current(a)).toBe("点z灯。");
  await a.press("id:chapter-0");
  await a.wait(100);
  await a.keyboard.press("x");
  expect(current(a)).toBe("落潮的港x口。");
  await a.press("id:chapter-1");
  await a.wait(100);
  await a.quitRequest();
  expect(a.quit()).toBe(true);
  expect(
    rows(a)
      .map((r) => r.pos)
      .sort(),
  ).toEqual([2, 5]);
  expect(read(a).books[0].chapters[1].bookmark).toBe(1);
  expect(a.storage()[positionStorageKey].includes("落潮")).toBe(false);
  expect(a.storage()["library.v1"].includes(positionStorageKey)).toBe(false);
  const n = await start(a.storage());
  await n.waitFor("已回到上次编辑位置");
  expect(current(n)).toBe("点z灯。");
  await n.keyboard.press("x");
  expect(current(n)).toBe("点zx灯。");
  await n.press("回到本章标记");
  await n.keyboard.press("y");
  expect(current(n)).toBe("点yzx灯。");
  await n.wait(1750);
  expect(n.shows("id:writingPositionHint")).toBe(false);
  expect(a.requests().length + n.requests().length).toBe(0);
});
test("关闭恢复后从首章进入，显式选择仍然生效，开关只存本机", async () => {
  const data = initial(),
    b = data.books[0];
  b.chapters[0].body = "首章";
  b.chapters.push({ ...chapter(2), body: "上次" });
  b.index = 1;
  const a = await open("../../App.tsx", { ...options, storage: fixture(data) });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("写作体验");
  expect(a.accessibility("id:restoreWritingPosition")?.selected).toBe(true);
  await a.press("id:restoreWritingPosition");
  expect(a.storage()[positionPreferenceKey]).toBe(undefined);
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  expect(a.storage()[positionPreferenceKey]).toBe("false");
  expect(a.storage()["library.v1"].includes("restoreWritingPosition")).toBe(
    false,
  );
  const n = await start(a.storage());
  expect(current(n)).toBe("首章");
  await n.press("id:chapter-1");
  await n.wait(160);
  expect(current(n)).toBe("上次");
  expect(n.shows("id:writingPositionHint")).toBe(false);
});
test("多段富文本按正文偏移恢复，中文组词中不覆盖已提交光标，关窗等候确认", async () => {
  const data = initial(),
    c = data.books[0].chapters[0];
  c.body = "潮汐\n江南夜雨";
  c.rich = {
    type: "doc",
    content: c.body.split("\n").map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text, marks: [{ type: "bold" }] }],
    })),
  };
  c.formatted = { body: c.body, doc: c.rich };
  const a = await start(fixture(data));
  await a.waitFor("id:formattedDraft");
  await a.type("id:draft", "。");
  await a.keyboard.press("left");
  await a.keyboard.press("left");
  await a.wait(3200);
  expect(rows(a)[0]?.pos).toBe(6);
  await a.compose("id:draft", "yu");
  await a.wait(3300);
  await a.window("main").pressClose();
  await a.waitFor("请先完成或取消输入法组词，再关闭");
  expect(rows(a)[0]?.pos).toBe(6);
  const n = await start(a.storage());
  await n.keyboard.press("x");
  expect(current(n)).toBe("潮汐\n江南夜x雨。");
  await n.wait(360);
  expect(
    read(n).books[0].chapters[0].rich.content[1].content[0].marks[0].type,
  ).toBe("bold");
});
test("预览滑动、返回章节及重启保留视口，不写入原稿", async () => {
  const data = initial(),
    b = data.books[0];
  b.chapters[0].body = "潮声渐起，归帆在望。\n".repeat(180);
  b.chapters.push({ ...chapter(2), body: "第二章" });
  data.preferences.typewriter = 50;
  const a = await start(fixture(data));
  await a.press("id:rail-预览");
  await a.wait(160);
  const delta = (app: App) => (app.layout("id:chapterThumb")?.y ?? 100) - 100;
  await a.wheel("id:draft", { y: 940 });
  await a.wait(240);
  const y = delta(a);
  expect(y > 30).toBe(true);
  await a.press("id:chapter-1");
  await a.wait(200);
  expect(delta(a)).toBe(0);
  expect(rows(a).some((r) => r.scrollTop > 500)).toBe(true);
  await a.press("id:chapter-0");
  await a.wait(240);
  expect(Math.abs(delta(a) - y) < 2).toBe(true);
  await a.quitRequest();
  const n = await start(a.storage());
  await n.wait(180);
  expect(Math.abs(delta(n) - y) < 2).toBe(true);
  expect(current(n)).toBe(b.chapters[0].body);
});
test("同名章节切书不共享本机光标，回到原书时只插在该书上次位置", async () => {
  const data = initial(),
    b = data.books[0],
    c = b.chapters[0];
  c.body = "灯港夜雨";
  c.bookmark = 2;
  const second = book(2);
  second.localBookId = 2;
  second.chapters[0].body = c.body;
  data.lastBookId = 2;
  data.books.push(second);
  const a = await start(fixture(data));
  await a.press("回到本章标记");
  await a.press("书架");
  await a.press("作品 2");
  await a.wait(130);
  expect(a.shows("id:writingPositionHint")).toBe(false);
  await a.type("id:draft", "。");
  await a.press("书架");
  await a.press("作品 1");
  await a.wait(150);
  await a.keyboard.press("x");
  expect(current(a)).toBe("灯港x夜雨");
  await a.wait(460);
  expect(read(a).books[1].chapters[0].body).toBe("灯港夜雨。");
  const keys = Object.keys(JSON.parse(a.storage()[positionStorageKey]));
  expect(keys.map((key) => key.split(":")[0]).sort()).toEqual(["1", "2"]);
  await a.press("工具");
  await a.press("导出 JSON");
  expect(a.value("id:transfer")!.includes(keys[0])).toBe(false);
});
test("超长普通稿的手动滚动和短稿大幅变化回退章末", async () => {
  const data = initial(),
    c = data.books[0].chapters[0];
  c.body = "江南灯火".repeat(41000);
  c.bookmark = 2;
  const a = await start(fixture(data));
  await a.press("回到本章标记");
  await a.scroll("id:draftScroll", 789);
  await a.wait(3300);
  const y = rows(a)[0]?.scrollTop;
  expect(y > 30).toBe(true);
  const b = await start(a.storage());
  await b.wait(160);
  expect(
    Math.abs(b.layout("id:draftScroll")!.y + 98 - b.layout("id:draft")!.y - y) <
      3,
  ).toBe(true);
  c.body = "短篇";
  const n = await start({ ...a.storage(), ...fixture(data) });
  await n.keyboard.press("x");
  expect(current(n)).toBe("短篇x");
});
test("同章在多段编辑器与预览间切换，保留手动滚动而不改正文", async () => {
  const data = initial(),
    c = data.books[0].chapters[0];
  c.body = "潮声渐起，归帆在望。\n".repeat(210);
  const a = await start(fixture(data));
  await a.waitFor("id:formattedDraft");
  await a.wheel("id:draft", { y: 820 });
  await a.wait(3300);
  const y = rows(a)[0]?.scrollTop;
  expect(y > 400).toBe(true);
  const thumb = () => a.layout("id:chapterThumb")!.y;
  const before = thumb();
  await a.press("id:rail-预览");
  await a.wait(300);
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(thumb()).toBe(before);
  await a.scroll("id:draft", 480);
  await a.wait(3300);
  const after = rows(a)[0]?.scrollTop;
  expect(Math.abs(after - y - 480) < 3).toBe(true);
  const last = thumb();
  expect(last > before).toBe(true);
  await a.press("id:rail-预览");
  await a.wait(3300);
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(thumb()).toBe(last);
  expect(Math.abs(rows(a)[0]?.scrollTop - after) < 3).toBe(true);
  expect(current(a)).toBe(c.body);
});
test("清空已编辑的章再切回，普通输入和富文本均可直接键入首字", async () => {
  for (const ratio of [0, 50] as const) {
    const d = initial(),
      b = d.books[0];
    d.preferences.typewriter = ratio;
    b.chapters[0].body = "旧文";
    b.chapters.push({ ...chapter(2), body: "邻章" });
    const a = await start(fixture(d));
    await a.type("id:draft", "。");
    await a.keyboard.press("mod+a");
    await a.keyboard.press("backspace");
    expect(current(a)).toBe("");
    await a.wait(400);
    expect(rows(a)[0]?.docSize).toBe(0);
    await a.press("id:chapter-1");
    await a.wait(150);
    await a.press("id:chapter-0");
    await a.wait(180);
    await a.keyboard.press("x");
    expect(current(a)).toBe("x");
    expect(a.shows("id:writingPositionHint")).toBe(false);
  }
});
test("多段改写的文档长度明显漂移时回到章末，即使纯文字长度未变", async () => {
  const data = initial(),
    c = data.books[0].chapters[0];
  c.body = "江".repeat(600);
  c.bookmark = 4;
  const a = await start(fixture(data));
  await a.press("回到本章标记");
  await a.wait(3300);
  expect(rows(a)[0]?.pos).toBe(4);
  c.body = "江\n".repeat(299) + "江江";
  const n = await start({ ...a.storage(), ...fixture(data) });
  await n.wait(180);
  await n.keyboard.press("x");
  expect(current(n)).toBe(c.body + "x");
});
