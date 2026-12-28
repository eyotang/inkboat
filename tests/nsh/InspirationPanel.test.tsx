import { expect, open, test } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
function note(content: string, sparkUpdated: number) {
  return {
    kind: "灵感" as const,
    removed: false,
    content,
    sparkUpdated,
    title: "保留标题",
  };
}
function fixture() {
  const data = initial(),
    a = data.books[0],
    b = book(2);
  a.name = "南港";
  b.name = "北山";
  b.localBookId = 2;
  a.chapters[0].body = "不出书的正文";
  a.cards.push(note("#沿海 晨雾", 1700000000000));
  b.cards.push(
    { ...note("#林间 苔痕", 1750000000000), syncJot: true },
    { ...note("废稿秘密", 1800000000000), removed: true },
  );
  b.jot = "#林间 苔痕";
  data.books.push(b);
  return data;
}
async function desk(data = fixture(), delay = 0, width = 1216) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width,
    height: 780,
    platform: "macos",
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.scene.writer": "fixture",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        delay,
        body: { done: true, response: "雾里长出一片森林。" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-灵感");
  await a.waitFor("id:inspirationPanel");
  return a;
}
type App = Awaited<ReturnType<typeof desk>>;
async function read(a: App) {
  await a.wait(350);
  return decode(a.storage()["library.v1"]);
}
test("本书与共享按更新时间检索，外书不可查改，收起保存本书便签", async () => {
  const a = await desk();
  expect(a.value("id:note-0")).toBe("#沿海 晨雾");
  await a.type("id:noteSearch", "2023");
  expect(a.value("id:note-0")).toBe("#沿海 晨雾");
  await a.clear("id:noteSearch");
  await a.type("id:noteSearch", "苔痕");
  expect(a.shows("id:note-0")).toBe(false);
  expect(a.shows("id:noteCopy-0")).toBe(false);
  await a.clear("id:noteSearch");
  await a.type("id:note-0", "上阶绿");
  await a.wait(740);
  const saved = (await read(a)).books;
  expect(saved[1].jot).toBe("#林间 苔痕");
  expect(saved[1].cards[0].title).toBe("保留标题");
  expect(saved[0].cards[0].content).toBe("#沿海 晨雾上阶绿");
  await a.press("id:noteAdd");
  await a.type("id:note-0", "#航线 抵岸");
  await a.press("id:writingPanelClose");
  const after = await read(a);
  expect(after.books[0].cards[1].content).toBe("#航线 抵岸");
  expect(after.books[0].cards[1].tag).toBe("航线");
  const b = await desk(after);
  expect(b.value("id:note-0")).toBe("#航线 抵岸");
  expect(b.requests().length).toBe(0);
});
test("按标签新增、复制与展开便签，确认后软删除，不影响同名外书便签", async () => {
  const a = await desk(fixture(), 0, 856);
  await a.press("id:noteFilter");
  expect(a.shows("林间")).toBe(false);
  await a.press("沿海");
  expect(a.shows("id:note-1")).toBe(false);
  await a.press("id:noteAdd");
  expect(a.value("id:note-0")).toBe("#沿海 ");
  const extra = "夜".repeat(82);
  await a.type("id:note-0", extra);
  await a.press("id:noteExpand-0");
  await a.waitFor("收起");
  await a.press("id:noteCopy-0");
  expect(a.clipboard()).toBe("#沿海 " + extra);
  await a.press("id:noteDelete-0");
  await a.press("id:noteCancel");
  expect(a.value("id:note-0")).toBe("#沿海 " + extra);
  await a.press("id:noteDelete-0");
  await a.press("id:noteConfirmDelete");
  const stored = await read(a),
    saved = stored.books;
  expect(stored.books[0].cards[1].removed).toBe(true);
  expect(saved[1].cards[0].removed).toBe(false);
});
test("AI 灵感预览先列明来源，确认后仅读最近八条、每条六十字，保留原笔记", async () => {
  const data = fixture();
  for (let i = 1; i <= 7; i++)
    data.books[0].cards.push(
      note("第" + i + "句" + "潮".repeat(60) + "不要发送", 1750000000000 + i),
    );
  data.promptEdits["inspiration.task"] = { text: "只写潮水" };
  const a = await desk(data);
  await a.press("id:noteGenerate");
  expect(a.requests().length).toBe(0);
  expect(a.texts().join("").includes("只写潮水")).toBe(true);
  await a.press("id:noteConfirmGenerate");
  await a.waitFor("已生成一条 AI 灵感");
  expect(a.requests().length).toBe(1);
  const payload = a.requests()[0].body!;
  for (const word of ["只写潮水", "第1句", "第7句", "晨雾"])
    expect(payload.includes(word)).toBe(true);
  for (const word of ["苔痕", "林间", "不要发送", "废稿秘密", "不出书的正文"])
    expect(payload.includes(word)).toBe(false);
  const stored = await read(a),
    b = stored.books[0];
  expect(stored.books[0].cards.at(-1)?.content).toBe(
    "#AI灵感 雾里长出一片森林。",
  );
  expect(b.cards[0].content).toBe("#沿海 晨雾");
});
test("关闭灵感面板会取消本次生成，迟到的答复不进入书库", async () => {
  const a = await desk(fixture(), 700);
  await a.press("id:noteGenerate");
  await a.press("id:noteConfirmGenerate");
  await a.waitUntil(() => a.requests().length > 0);
  await a.press("id:writingPanelClose");
  await a.wait(730);
  expect((await read(a)).books[0].cards.length).toBe(1);
  expect((await read(a)).inspirations).toEqual([]);
});
test("输入井号可补全已有标签，中文组词期间保持便签打开", async () => {
  const a = await desk();
  await a.press("id:noteAdd");
  await a.type("id:note-0", "#");
  await a.press("role:button[补全标签沿海]");
  expect(a.value("id:note-0")).toBe("#沿海 ");
  await a.compose("id:note-0", "hai");
  await a.press("id:writingPanelClose");
  expect(a.shows("id:inspirationPanel")).toBe(true);
  await a.compose("id:note-0", "");
  await a.type("id:note-0", "岸边");
  await a.press("id:writingPanelClose");
  expect((await read(a)).books[0].cards.at(-1)?.content).toBe("#沿海 岸边");
});
