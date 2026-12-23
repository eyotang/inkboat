import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import {
  positionStorageKey,
  type WritingPositionTable,
} from "../../src/core/writingPosition";

const body = Array.from(
  { length: 70 },
  (_, i) => "第" + (i + 1) + "次潮汐，渡船还在港口等候。",
).join("\n");
function sample(plain = false) {
  const data = initial(),
    book = data.books[0];
  book.chapters[0].body = plain ? body.replaceAll("\n", "").repeat(4) : body;
  book.chapters.push({ ...chapter(2), body: "尾声" });
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function start(storage: Record<string, string>) {
  const a = await open("../../App.tsx", {
    storage,
    clock: {},
    platform: "macos",
    width: 1512,
    height: 875,
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  await a.wait(180);
  return a;
}
type App = Awaited<ReturnType<typeof start>>;
const top = (a: App) => 136 - a.layout("id:chapterTitle")!.y;
const record = (a: App) =>
  Object.values(
    JSON.parse(a.storage()[positionStorageKey] ?? "{}") as WritingPositionTable,
  )[0];
test("长章章名、正文与边栏滚轮共用坐标。章名输入不改正文，点击回顶保留原文", async () => {
  const a = await start(sample());
  expect(top(a)).toBe(0);
  await a.type("id:chapterTitle", "");
  await a.keyboard.press("x");
  expect(a.value("id:chapterTitle")?.includes("x")).toBe(true);
  expect(a.value("id:draft")).toBe(body);
  await a.wheel("id:chapterTitle", { y: 24 });
  await a.wait(100);
  expect(top(a)).toBe(24);
  await a.wheel("id:sheetLeft", { y: 96 });
  await a.wait(100);
  expect(a.shows("id:chapterTitle")).toBe(false);
  expect(a.shows("id:chapterTop")).toBe(false);
  await a.wheel("id:sheetRight", { y: 1 });
  await a.wait(100);
  expect(a.shows("id:chapterTitle")).toBe(false);
  expect(a.shows("id:chapterTop")).toBe(true);
  await a.wait(1800);
  expect(a.shows("id:chapterTop")).toBe(false);
  await a.wheel("id:draft", { y: 490 });
  await a.hover("id:chapterTop");
  await a.wait(1900);
  expect(a.shows("id:chapterTop")).toBe(true);
  await a.hover("id:draft");
  await a.wait(200);
  expect(a.shows("id:chapterTop")).toBe(false);
  await a.wheel("id:draft", { y: 9999 });
  await a.wait(3600);
  expect(a.shows("id:chapterTop")).toBe(true);
  expect(a.layout("id:chapterTop")!.x).toBe(1400);
  expect(a.layout("id:chapterTop")!.y).toBe(785);
  expect(record(a).scrollTop).toBe(98 + 70 * 58 + 40 - 747);
  await a.press("id:chapterTop");
  await a.wait(450);
  expect(top(a)).toBe(0);
  expect(a.shows("id:chapterTop")).toBe(false);
  expect(a.value("id:draft")).toBe(body);
  expect(a.value("id:chapterTitle")?.includes("x")).toBe(true);
});
for (const plain of [false, true]) {
  test(
    (plain ? "单段" : "多段") + "滚动后切章、重开和回顶，未变更正文与历史",
    async () => {
      const a = await start(sample(plain));
      const original = a.value("id:draft");
      await a.wheel("id:sheetRight", { y: 314 });
      await a.wait(3300);
      expect(a.shows("id:chapterTitle")).toBe(false);
      expect(record(a).scrollTop).toBe(314);
      const thumb = a.layout("id:chapterThumb");
      expect(thumb!.y > 100).toBe(true);
      await a.press("id:chapter-1");
      await a.wait(180);
      expect(top(a)).toBe(0);
      expect(a.shows("id:chapterTop")).toBe(false);
      expect(a.shows("id:chapterTrack")).toBe(false);
      await a.press("id:chapter-0");
      await a.wait(220);
      expect(a.shows("id:chapterTitle")).toBe(false);
      expect(a.layout("id:chapterThumb")).toEqual(thumb);
      await a.quitRequest();
      const b = await start(a.storage());
      expect(b.shows("id:chapterTitle")).toBe(false);
      expect(b.layout("id:chapterThumb")).toEqual(thumb);
      await b.wheel("id:sheetLeft", { y: 110 });
      await b.wait(90);
      await b.press("id:chapterTop");
      await b.wait(540);
      expect(top(b)).toBe(0);
      expect(b.value("id:draft")).toBe(original);
      const current = JSON.parse(b.storage()["library.v1"]).books[0]
        .chapters[0];
      expect(current.body).toBe(original);
      expect(current.history).toEqual([]);
      expect(b.requests().length).toBe(0);
    },
  );
}
test("拖动滚动条、点按轨道翻页、重选章节中止回顶", async () => {
  const a = await start(sample());
  const thumb = () => a.layout("id:chapterThumb")!;
  expect(thumb().y).toBe(100);
  await a.drag("id:chapterThumb", { x: 0, y: 190 });
  await a.wait(120);
  expect(Math.abs(thumb().y - 290) <= 1).toBe(true);
  await a.press("id:chapterTrack", { position: { x: 6, y: 675 } });
  await a.wait(120);
  expect(thumb().y > 410).toBe(true);
  await a.press("id:chapterTrack", { position: { x: 6, y: 6 } });
  await a.wait(120);
  expect(Math.abs(thumb().y - 290) <= 1).toBe(true);
  await a.press("id:chapterTop");
  await a.wait(60);
  await a.press("id:chapter-1");
  await a.wait(520);
  expect(a.value("id:draft")).toBe("尾声");
  expect(top(a)).toBe(0);
  expect(a.shows("id:chapterTop")).toBe(false);
});
test("正文滚轮中断回顶，取词时暂时隐藏按钮，短章不残留滚动条", async () => {
  const a = await start(sample());
  await a.wheel("id:draft", { y: 9000 });
  await a.wait(170);
  await a.press("取词");
  await a.wait(100);
  expect(a.shows("id:chapterTop")).toBe(false);
  await a.keyboard.press("escape");
  await a.waitFor("id:chapterTop");
  a.clock!.pause();
  await a.press("id:chapterTop");
  await a.clock!.runFor(80);
  const y = a.layout("id:chapterThumb")!.y;
  expect(y > 100 && y < 700).toBe(true);
  await a.wheel("id:draft", { y: 450 });
  a.clock!.resume();
  await a.wait(620);
  expect(a.layout("id:chapterThumb")!.y > y).toBe(true);
  await a.press("id:chapter-1");
  await a.wait(200);
  expect(a.shows("id:chapterTrack")).toBe(false);
  expect(a.shows("id:chapterTop")).toBe(false);
});
test("滚动后点回顶保持正文输入焦点，随后按键写在原光标位置", async () => {
  const a = await start(sample());
  await a.type("id:draft", "");
  await a.keyboard.press("mod+up");
  await a.keyboard.press("right");
  await a.wheel("id:draft", { y: 820 });
  await a.waitFor("id:chapterTop");
  await a.press("id:chapterTop");
  await a.wait(500);
  expect(top(a)).toBe(0);
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe(body.slice(0, 1) + "x" + body.slice(1));
  expect(a.value("id:chapterTitle")).toBe("第1章");
});
