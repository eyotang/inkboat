import { open, test, expect } from "nsh/test";
import { initial, type DocumentNode } from "../../src/core/library";
const route = "POST http://127.0.0.1:11434/api/generate";
const prefix = "沈川从口袋里掏出一张泛黄的船票，";
const result = "船已经靠岸。";
const reply =
  JSON.stringify({
    response: result,
    done: true,
    done_reason: "stop",
    eval_count: 6,
  }) + "\n";
async function start(tail: string, chapter = false, status = 200) {
  const data = initial(),
    b = data.books[0],
    c = b.chapters[0];
  b.cards.push({
    kind: "角色",
    title: "沈川",
    character: { role: 0, appearance: "旧呢大衣" },
    content: "",
    removed: false,
  });
  c.body = prefix + tail;
  const doc: DocumentNode = {
    type: "doc",
    content: c.body.split("\n").map((text, i) => ({
      type: "paragraph",
      content: text
        ? [{ type: "text", text, marks: i ? [] : [{ type: "bold" }] }]
        : [],
    })),
  };
  c.rich = doc;
  c.formatted = { doc, body: c.body };
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1216,
    height: 880,
    clock: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.remembered": "fiction",
      ew_ai_copilot_config: JSON.stringify({ enabled: !chapter }),
    },
    network: { [route]: { status, body: reply } },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:formattedDraft");
  if (chapter) {
    await a.press("工具");
    await a.press("仅本章开启行内续写");
    await a.waitFor("关闭行内续写");
    expect(a.shows("id:formattedDraft")).toBe(true);
  }
  await a.type("id:draft", "");
  await a.keyboard.press("mod+down");
  for (let i = 0; i < tail.length; i++) await a.keyboard.press("left");
  await a.type("id:draft", "低声说，");
  return a;
}
const entered = prefix + "低声说，";
for (const chapter of [false, true]) {
  test(
    (chapter ? "单章行内续写" : "底栏自动补全") +
      "保留末尾空段、原有加粗、一次撤销和重做",
    async () => {
      const tail = "\n\n";
      const a = await start(tail, chapter);
      expect(a.value("id:draft")).toBe(entered + tail);
      await a.waitFor("id:inlineGhost", { timeout: 4100 });
      expect(a.value("id:draft")).toBe(entered + tail);
      expect(a.requests().length).toBe(1);
      await a.keyboard.press("tab");
      await a.wait(480);
      expect(a.value("id:draft")).toBe(entered + result + tail);
      const read = () => JSON.parse(a.storage()["library.v1"]).books[0];
      const b = read(),
        c = b.chapters[0];
      expect(b.runs.length).toBe(1);
      expect(c.formatted.doc.content.length).toBe(3);
      expect(c.formatted.doc.content[0].content[0].marks[0].type).toBe("bold");
      expect(Object.values(c.aiDays)[0]).toBe(6);
      await a.press("id:draft-undo");
      expect(a.value("id:draft")).toBe(entered + tail);
      await a.press("id:draft-redo");
      expect(a.value("id:draft")).toBe(entered + result + tail);
      await a.wait(500);
      expect(read().runs.length).toBe(1);
      expect(a.requests().length).toBe(1);
    },
  );
}
test("段后有正文不发起请求，快捷取词期间也不触发补全", async () => {
  const a = await start("\n尾声");
  await a.wait(1950);
  expect(a.requests().length).toBe(0);
  await a.keyboard.press("mod+down");
  await a.type("id:draft", "又写了几行新的文字，风渐渐停了。");
  await a.keyboard.press("mod+shift+l");
  await a.waitFor("id:wordPickerSearch");
  await a.wait(1950);
  expect(a.requests().length).toBe(0);
});
test("HTTP 429 后同一模型一分钟内停止补全，过期需重新输入才会触发", async () => {
  const a = await start("", true, 429);
  await a.waitFor("请求频繁，自动补全暂停一分钟", { timeout: 4100 });
  expect(a.requests().length).toBe(1);
  await a.clock!.fastForward(12000);
  await a.type("id:draft", "渡口的人已经走了，只留下了一封信。");
  await a.wait(1950);
  expect(a.requests().length).toBe(1);
  await a.clock!.fastForward(60000);
  expect(a.requests().length).toBe(1);
  await a.type("id:draft", "信封里面装着一枚古旧的铜制钥匙。");
  await a.wait(1950);
  expect(a.requests().length).toBe(2);
});
test("灰字预览随长稿滚动，移出屏幕后不占用 Tab，返回原位可放弃", async () => {
  const tail = "\n".repeat(26);
  const a = await start(tail);
  expect(a.value("id:draft") === entered + tail).toBe(true);
  await a.waitFor("id:inlineGhost", { timeout: 4100 });
  const y = a.layout("id:inlineGhost")!.y;
  await a.wheel("id:draft", { y: -40 });
  await a.wait(100);
  console.log("ghost", y, a.layout("id:inlineGhost")?.y);
  expect(Math.abs(a.layout("id:inlineGhost")!.y - y - 40) < 2).toBe(true);
  await a.wheel("id:draft", { y: 640 });
  await a.wait(100);
  expect(a.shows("id:inlineGhost")).toBe(false);
  await a.wheel("id:draft", { y: -600 });
  await a.waitFor("id:inlineGhost");
  await a.keyboard.press("escape");
  expect(a.shows("id:inlineGhost")).toBe(false);
  expect(a.value("id:draft") === entered + tail).toBe(true);
  expect(a.requests().length).toBe(1);
});
test("移向后面的空段时清除旧建议，移动光标不再发起请求", async () => {
  const a = await start("\n\n");
  await a.waitFor("id:inlineGhost", { timeout: 4000 });
  await a.keyboard.press("right");
  await a.wait(150);
  expect(a.shows("id:inlineGhost")).toBe(false);
  await a.clock!.fastForward(9500);
  expect(a.requests().length).toBe(1);
  expect(a.value("id:draft")).toBe(entered + "\n\n");
});
test("在空段前采纳，撤销和重做后继续输入不会跳到最后一个空段", async () => {
  const tail = "\n".repeat(23);
  const a = await start(tail);
  await a.waitFor("id:inlineGhost", { timeout: 4100 });
  await a.wheel("id:draft", { y: -58 });
  await a.wait(100);
  const y = a.layout("id:chapterThumb")!.y;
  for (const key of ["tab", "mod+z", "mod+shift+z"]) {
    await a.keyboard.press(key);
    await a.wait(340);
    expect(a.value("id:draft")).toBe(
      entered + (key === "mod+z" ? "" : result) + tail,
    );
    expect(Math.abs(a.layout("id:chapterThumb")!.y - y) < 2).toBe(true);
  }
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe(entered + result + "x" + tail);
});
