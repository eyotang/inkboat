import { open, test, expect } from "nsh/test";
const opts = { width: 1100, height: 950, platform: "macos" as const };
for (const [kind, name] of [
  ["角色", "角色关系画布"],
  ["大纲", "故事线导图"],
  ["时间线", "时间线关系图"],
]) {
  test(kind + "连线、拖动与重开", async () => {
    const raw = JSON.stringify({
      index: 0,
      books: [
        {
          name: "书",
          index: 0,
          notes: "",
          chapters: [],
          cards: ["初见", "重逢"].map((title) => ({
            kind,
            title,
            content: "",
            removed: false,
          })),
        },
      ],
    });
    const app = await open("../../App.tsx", {
      ...opts,
      storage: { "library.v1": raw },
    });
    await app.waitFor("已保存");
    await app.press("继续写作");
    await app.press("工具");
    await app.press("参考与素材");
    await app.press(kind + "卡");
    await app.press("初见");
    await app.press(name);
    await app.type("id:relationLabel", "别离");
    await app.press("连接 → 重逢");
    await app.waitFor("断开 · 别离 → 重逢");
    const rect = app.layout("id:relations")!;
    expect(rect.width > 200 && rect.height > 40).toBe(true);
    await app.drag("id:node-0", "id:node-1");
    await app.waitFor("已保存");
    const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
    await next.waitFor("已保存");
    await next.press("继续写作");
    await next.press("工具");
    await next.press("参考与素材");
    await next.press(kind + "卡");
    if (kind !== "时间线")
      expect(next.layout("初见")!.y > next.layout("重逢")!.y).toBe(true);
    await next.press("初见");
    await next.press(name);
    await next.press("断开 · 别离 → 重逢");
    await next.waitFor("连接 → 重逢");
  });
}
test("角色卡定位下一个同名片段，预览不发送", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "晚风中的阿青。");
  await app.press("工具");
  await app.press("参考与素材");
  await app.press("角色卡");
  await app.press("新建卡片");
  await app.type("id:cardTitle", "阿青");
  await app.press("高亮下一处角色名");
  await app.keyboard.press("mod+shift+/");
  expect(app.value("id:modelDraft")).toBe("阿青");
  expect(app.requests().length).toBe(0);
});
test("时间线日期视图保留手排，空角色模板重开", async () => {
  const cards = ["2025-10-3 风", "2025年2月4日 雨", "2025-02-29 无效"].map(
    (title) => ({ kind: "时间线", title, content: "", removed: false }),
  );
  const raw = JSON.stringify({
    index: 0,
    books: [{ name: "合成", index: 0, chapters: [], notes: "", cards }],
  });
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("参考与素材");
  await a.press("时间线卡");
  expect(a.layout(cards[1].title)!.y < a.layout(cards[0].title)!.y).toBe(true);
  expect(a.layout(cards[2].title)!.y > a.layout(cards[0].title)!.y).toBe(true);
  await a.press(cards[1].title);
  await a.waitFor("2025-02-04");
  await a.press("时间线关系图");
  await a.press("按日期查看关系图");
  await a.drag("id:node-0", "id:node-1");
  await a.press("角色卡");
  await a.press("新建卡片");
  await a.type("id:cardTitle", "船夫");
  await a.press("填入角色模板");
  expect(a.shows("填入角色模板")).toBe(false);
  await a.waitFor("已保存");
  const saved = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(saved.cards[0].title).toBe(cards[0].title);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("工具");
  await b.press("参考与素材");
  await b.press("角色卡");
  await b.press("船夫");
  expect(b.value("id:cardContent")!.includes("目标与动机")).toBe(true);
});
