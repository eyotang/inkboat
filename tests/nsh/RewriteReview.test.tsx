import { open, test, expect } from "nsh/test";
import { chapter, initial, decode } from "../../src/core/library";
const source = "潮声。\n信。\n归舟。";
const response = "远处汽笛响了！！";
async function desk(body = source, output = response, typewriter = false) {
  const data = initial(),
    b = data.books[0];
  b.name = "雾港来信";
  b.chapters[0].body = body;
  b.chapters.push({ ...chapter(2), body: "隔章。" });
  if (typewriter) data.preferences.typewriter = 50;
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    clock: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.remembered": "fixture",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body:
          JSON.stringify({ response: output, done: true, eval_count: 9 }) +
          "\n",
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  async function generate(all = false) {
    await a.type("id:draft", "");
    if (all) await a.keyboard.press("mod+a");
    else {
      await a.keyboard.press("mod+up");
      await a.keyboard.press("down");
      await a.keyboard.press("mod+shift+right");
    }
    await a.waitFor("id:selectionMenu");
    await a.press("id:bubble-AI润色");
    await a.press("id:bubble-润色");
  }
  async function saved() {
    await a.wait(1000);
    return decode(a.storage()["library.v1"]).books[0];
  }
  async function counts() {
    const c = (await saved()).chapters[0];
    const total = (d?: Record<string, number>) =>
      Object.values(d ?? {}).reduce((x, y) => x + y, 0);
    return [
      total(c.days),
      total(c.aiDays),
      total(c.textStats?.days),
      total(c.textStats?.aiDays),
    ];
  }
  return { a, generate, saved, counts };
}
const next = source.replace("信。", response);
test("改写完成后即可保存，新文与快照可重开但审阅控件不写入正文", async () => {
  const { a, generate, saved } = await desk();
  await generate();
  await a.waitFor("AI 已修改");
  expect(a.value("id:draft")).toBe(next);
  const b = await saved();
  expect(b.chapters[0].body).toBe(next);
  expect(b.chapters[0].rich).toBe(null);
  expect(b.chapters[0].history[0]).toBe(source);
  expect(b.chapters[0].versionMeta?.[0]?.remark).toBe("划词替换前");
  const reopened = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    storage: a.storage(),
  });
  await reopened.waitFor("已保存");
  await reopened.press("继续写作");
  expect(reopened.value("id:draft")).toBe(next);
  expect(reopened.shows("id:rewriteReview")).toBe(false);
});
test("废弃只取消本次贡献，撤销废弃和重做不计成手打字数", async () => {
  const { a, generate, counts, saved } = await desk();
  await generate();
  await a.waitFor("AI 已修改");
  expect(await counts()).toEqual([6, 6, 5, 5]);
  await a.press("id:reviewDiscard");
  expect(await counts()).toEqual([0, 0, 0, 0]);
  expect((await saved()).runs.length).toBe(0);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(next);
  expect(await counts()).toEqual([6, 6, 5, 5]);
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe(source);
  expect(await counts()).toEqual([0, 0, 0, 0]);
  expect(a.requests().length).toBe(1);
});
test("采纳不重复入账，撤销和重做仍按原口径统计", async () => {
  const { a, generate, counts } = await desk();
  await generate();
  await a.waitFor("AI 已修改");
  await a.press("id:reviewAccept");
  expect(await counts()).toEqual([6, 6, 5, 5]);
  await a.press("id:draft-undo");
  expect(await counts()).toEqual([0, 0, 0, 0]);
  await a.press("id:draft-redo");
  expect(await counts()).toEqual([6, 6, 5, 5]);
  expect(a.shows("AI 已修改")).toBe(false);
});
test("审阅时在正文首尾续写，废弃后保留两处手写文本及统计", async () => {
  const { a, generate, counts } = await desk();
  await generate();
  await a.waitFor("AI 已修改");
  await a.type("id:draft", "");
  await a.keyboard.press("mod+up");
  await a.type("id:draft", "晨");
  await a.keyboard.press("mod+down");
  await a.type("id:draft", "晚");
  expect(a.value("id:draft")).toBe("晨" + next + "晚");
  await a.press("id:reviewDiscard");
  expect(a.value("id:draft")).toBe("晨" + source + "晚");
  expect(await counts()).toEqual([2, 0, 2, 0]);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("晨" + next + "晚");
  expect(await counts()).toEqual([8, 6, 7, 5]);
});
test("手改高亮内文字后停止跟踪，不能废弃已经编辑过的新文", async () => {
  const { a, generate, saved } = await desk();
  await generate();
  await a.waitFor("AI 已修改");
  await a.type("id:draft", "");
  await a.keyboard.press("mod+up");
  await a.keyboard.press("down");
  await a.keyboard.press("right");
  await a.type("id:draft", "方");
  expect(a.shows("id:reviewDiscard")).toBe(false);
  expect((await saved()).chapters[0].body).toBe(next.replace("远处", "远方处"));
});
test("切章结束审阅，保留已落入正文的新文，不能跨章回滚", async () => {
  const { a, generate, saved } = await desk();
  await generate();
  await a.waitFor("AI 已修改");
  await a.press("id:chapter-1");
  expect(a.value("id:draft")).toBe("隔章。");
  expect(a.shows("id:reviewDiscard")).toBe(false);
  await a.press("id:chapter-0");
  expect(a.value("id:draft")).toBe(next);
  expect(a.shows("id:reviewAccept")).toBe(false);
  expect((await saved()).chapters[1].body).toBe("隔章。");
});
test("滚出视口隐藏，滚回后仍可比较并废弃", async () => {
  const body = source + "\n云海。".repeat(40);
  const { a, generate } = await desk(body);
  await generate();
  await a.waitFor("AI 已修改");
  await a.wait(100);
  const box = a.layout("id:rewriteReview")!;
  expect(box.width).toBe(380);
  expect(box.clipped).toBe(false);
  await a.scroll("id:draft", 500);
  const off = a.layout("id:rewriteReview");
  expect(!off || off.hidden || off.clipped || off.height === 0).toBe(true);
  await a.scroll("id:draft", -500);
  await a.press("id:reviewDiscard");
  expect(a.value("id:draft")).toBe(body);
});
test("打字机单行原稿可审阅跨段结果，废弃后恢复输入方式", async () => {
  const { a, generate } = await desk("信。", "风起。\n灯灭。", true);
  expect(a.shows("id:typewriter")).toBe(true);
  await generate(true);
  await a.waitFor("AI 已修改");
  expect(a.value("id:draft")).toBe("风起。\n灯灭。");
  expect(a.shows("id:formattedDraft")).toBe(true);
  await a.press("id:reviewDiscard");
  expect(a.shows("id:typewriter")).toBe(true);
  expect(a.value("id:draft")).toBe("信。");
});
test("相同结果和空响应均不替换，不新增记录或计数", async () => {
  for (const output of ["信。", "   "]) {
    const { a, generate, saved } = await desk(source, output);
    await generate();
    await a.wait(600);
    expect(a.shows("AI 已修改")).toBe(false);
    expect(a.value("id:draft")).toBe(source);
    expect((await saved()).runs.length).toBe(0);
  }
});
