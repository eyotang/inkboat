import { open, test, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";
import { chapterEnd, chapterSource } from "../../src/core/newChapter";
import { executeBookTool } from "../../src/core/bookTools";
import { digest } from "../../src/exchange/archive";

const opts = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  clock: {},
};
const original = "暮色爬上山坡";
function fixture(draft = false) {
  const data = initial(),
    owner = data.books[0];
  owner.name = "归舟";
  const other = book(2);
  other.localBookId = 2;
  other.name = "风声";
  data.books.push(other);
  if (!draft) owner.chapters[0].body = original;
  else {
    const end = chapterEnd(owner);
    if (!end.ready) throw Error();
    const refs = executeBookTool(owner, [], {
      id: "r",
      name: "read_references",
      args: {},
    });
    const base = digest(
      new TextEncoder().encode(chapterSource(owner, end, refs)),
    );
    owner.runs.unshift({
      time: 1,
      task: "写作对话",
      model: "fixture",
      applied: false,
      output: original,
      inputTokens: 1,
      outputTokens: 1,
      turn: {
        question: "请写一章",
        thread: "1",
        newChapter: {
          title: "暮色",
          placement: end.placement,
          base,
          volume: end.volume,
          volumeId: end.volumeId,
          verbatim: false,
        },
      },
    });
  }
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
type App = Awaited<ReturnType<typeof open>>;
const owner = (a: App) => JSON.parse(a.storage()["library.v1"]!).books[0];
async function show(a: App) {
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("故事状态");
  await a.waitFor("管理范例");
}
test("亲自确认范文，另一本书选用，重开仍需主动预览带入，移除后不可再用", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture() });
  await show(a);
  await a.press("管理范例");
  await a.press("选取本章范文");
  expect(a.value("id:authorPassage")).toBe(original);
  await a.press("确认选为范文");
  await a.waitFor("已保存本章范文");
  await a.press("选择作品");
  await a.press("风声");
  await a.press("选择写作范文");
  await a.press("我的《归舟》");
  await a.wait(430);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await show(b);
  expect(b.shows("我的《归舟》")).toBe(true);
  expect(b.value("id:studioQuestion")).toBe("");
  await b.press("预览本次范例");
  await b.press("带入这些范例");
  expect(b.value("id:studioQuestion")!.includes(original)).toBe(true);
  expect(b.requests().length).toBe(0);
  const c = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await show(c);
  await c.press("选择作品");
  await c.press("归舟");
  await c.press("管理范例");
  await c.press("移除本章范文");
  await c.press("确认移除范例");
  await c.press("选择作品");
  await c.press("风声");
  await c.waitFor("所选范文已失效");
  await c.press("预览本次范例");
  expect(c.shows("带入这些范例")).toBe(false);
  expect(c.requests().length).toBe(0);
});
test("学习限开启后采纳的模型候选，编辑保存形成一条改例，关闭需确认并清除改例但保留正文", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture(true) });
  await show(a);
  await a.press("允许这本书使用我的手改作为范例 · 关");
  await a.waitFor("允许这本书使用我的手改作为范例 · 开");
  await a.press("故事状态");
  await a.press("采用新章候选");
  await a.press("确认采用新章");
  await a.waitFor("已采用新章");
  await a.press("返回工作台");
  await a.press("继续写作");
  await a.type("id:draft", "，月亮升起。");
  await a.wait(530);
  const c = owner(a).chapters[0];
  expect(c.editPairs?.length).toBe(1);
  expect(c.editPairs[0].before).toBe(original);
  expect(c.editPairs[0].after).toBe(c.body);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await show(b);
  await b.press("管理范例");
  await b.waitFor("删除这条改例");
  await b.press("允许这本书使用我的手改作为范例 · 开");
  await b.press("取消移除");
  expect(b.shows("删除这条改例")).toBe(true);
  await b.press("允许这本书使用我的手改作为范例 · 开");
  await b.press("关闭并清除");
  await b.wait(460);
  expect(owner(b).chapters[0].body).toBe(c.body);
  expect(owner(b).learnEdits).toBe(false);
  expect(!!owner(b).chapters[0].editPairs).toBe(false);
  expect(!!owner(b).chapters[0].editOrigin).toBe(false);
  expect(b.requests().length).toBe(0);
});
