import { expect, open, test } from "nsh/test";
import { book, initial } from "../../src/core/library";
const view = {
  platform: "macos" as const,
  width: 1180,
  height: 720,
  network: {},
};
const paragraphs = Array(14).fill("潮".repeat(32)).join("\n");
function fixture() {
  const data = initial();
  data.books.push(book(2));
  for (const [index, b] of data.books.entries()) {
    b.chapters[0].body = paragraphs;
    b.cards.push(
      {
        kind: "角色",
        title: index ? "远客" : "沈川",
        content: "",
        removed: false,
        character: { aliases: ["潮"], role: 0, appearance: "黑色外套" },
      },
      {
        kind: "设定",
        title: "潮",
        content: "<p>退潮时鸣钟</p>",
        removed: false,
        world: { type: 0 },
      },
    );
  }
  return data;
}
async function start() {
  const a = await open("../../App.tsx", {
    ...view,
    storage: { "library.v1": JSON.stringify(fixture()) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:formattedDraft");
  return a;
}
test("悬停同名角色和设定，只取消当前作品别名的自动提示，重启后精确恢复", async () => {
  const a = await start();
  await a.hover("id:draft");
  await a.waitFor("id:entityHover");
  await a.waitFor("2条关联");
  await a.waitFor("沈川");
  await a.waitFor("外貌：黑色外套");
  await a.waitFor("退潮时鸣钟");
  expect(a.shows("远客")).toBe(false);
  await a.press("id:dismissEntity");
  expect(a.shows("id:entityHover")).toBe(false);
  await a.wait(475);
  const data = JSON.parse(a.storage()["library.v1"]);
  expect(data.books[0].dismissedHighlights).toEqual(["潮"]);
  expect(data.books[1].dismissedHighlights).toBe(undefined);
  expect(data.books[0].chapters[0].history).toEqual([]);
  expect(data.books[0].chapters[0].formatted).toBe(null);
  const b = await open("../../App.tsx", { ...view, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.hover("id:draft");
  expect(b.shows("id:entityHover")).toBe(false);
  await b.press("偏好");
  await b.press("id:dismissedList");
  await b.press("恢复 潮 的高亮");
  await b.waitFor("当前作品没有已取消的高亮。");
  await b.press("完成");
  await b.hover("id:draft");
  await b.waitFor("id:entityHover");
  expect(b.requests().length).toBe(0);
});
test("角色设定高亮开关不改原稿，退出浮卡后不残留上本书资料", async () => {
  const a = await start();
  await a.press("偏好");
  await a.press("角色设定高亮");
  await a.press("完成");
  await a.hover("id:draft");
  expect(a.shows("id:entityHover")).toBe(false);
  expect(a.value("id:draft")).toBe(paragraphs);
  await a.wait(500);
  const data = JSON.parse(a.storage()["library.v1"]);
  expect(data.preferences.entityHighlightEnabled).toBe(false);
  expect(data.books[0].chapters[0].rich).toBe(null);
});
test("打字机跟随章末后悬停仍显示关联角色和设定", async () => {
  const data = fixture();
  data.preferences.typewriter = 60;
  const a = await open("../../App.tsx", {
    ...view,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:typewriter");
  await a.type("id:draft", "潮");
  await a.wait(280);
  await a.hover("id:draft");
  await a.waitFor("2条关联");
  await a.waitFor("沈川");
  await a.waitFor("退潮时鸣钟");
});
test("高密度长章超过十五万字符，滚动、恢复高亮及编辑撤销保留原稿和普通稿格式", async () => {
  const data = fixture(),
    c = data.books[0].chapters[0];
  data.preferences.paragraphGap = false;
  c.body = Array(1600).fill("潮".repeat(96)).join("\n");
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...view,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:formattedDraft");
  await a.wheel("id:draft", { y: 84030 });
  await a.wait(250);
  const y = a.layout("id:chapterThumb")!.y;
  expect(y > 120).toBe(true);
  await a.hover("id:draft");
  await a.waitFor("2条关联");
  await a.press("id:dismissEntity");
  await a.waitFor("id:entityNotice");
  await a.wait(280);
  expect(a.layout("id:chapterThumb")!.y).toBe(y);
  await a.press("偏好");
  await a.press("id:dismissedList");
  await a.press("全部恢复");
  await a.waitFor("已恢复当前作品的全部自动高亮");
  await a.press("完成");
  await a.wait(250);
  expect(a.layout("id:chapterThumb")!.y).toBe(y);
  await a.hover("id:draft");
  await a.waitFor("2条关联");
  await a.type("id:draft", "舟");
  expect(a.value("id:draft")!.length).toBe(c.body.length + 1);
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft") === c.body).toBe(true);
  await a.wait(600);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(saved.dismissedHighlights).toEqual([]);
  expect(saved.chapters[0].formatted).toBe(null);
  expect(saved.chapters[0].body === c.body).toBe(true);
});
test("纯文本标注跟随编辑、撤销和偏好开关，不生成富文本", async () => {
  const a = await start();
  await a.press("字体");
  await a.press("纯文本输入");
  await a.press("完成");
  await a.waitFor("id:plainEntities");
  await a.type("id:draft", "");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("backspace");
  expect(a.shows("id:plainEntities")).toBe(false);
  await a.press("id:draft-undo");
  await a.waitFor("id:plainEntities");
  expect(a.value("id:draft")).toBe(paragraphs);
  await a.press("偏好");
  await a.press("角色设定高亮");
  await a.press("完成");
  expect(a.shows("id:plainEntities")).toBe(false);
  await a.wait(480);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(saved.body).toBe(paragraphs);
  expect(saved.formatted).toBe(null);
});
test("带外部格式的原稿回退后保留名称标注，关闭高亮和重开不覆盖未知属性", async () => {
  const data = fixture(),
    c = data.books[0].chapters[0];
  c.body = "岸边的沈川，也叫潮。";
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { foreignStyle: "keep" },
        content: [{ type: "text", text: c.body }],
      },
    ],
  };
  c.rich = doc;
  c.formatted = { body: c.body, doc };
  const a = await open("../../App.tsx", {
    ...view,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:plainEntities");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.press("偏好");
  await a.press("角色设定高亮");
  await a.press("完成");
  expect(a.shows("id:plainEntities")).toBe(false);
  await a.wait(480);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(saved.formatted).toEqual(c.formatted);
  expect(saved.rich).toEqual(doc);
  const b = await open("../../App.tsx", { ...view, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  expect(b.shows("id:plainEntities")).toBe(false);
  await b.press("偏好");
  await b.press("角色设定高亮");
  await b.press("完成");
  await b.waitFor("id:plainEntities");
  expect(b.value("id:draft")).toBe(c.body);
});
