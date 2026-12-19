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
    const app = await open("./App.tsx", {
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
    const next = await open("./App.tsx", { ...opts, storage: app.storage() });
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
  const app = await open("./App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "晚风中的阿青。");
  await app.press("工具");
  await app.press("参考与素材");
  await app.press("角色卡");
  await app.press("新建卡片");
  await app.type("id:cardTitle", "阿青");
  await app.press("高亮下一处角色名");
  await app.keyboard.press("mod+l");
  expect(app.value("id:modelDraft")).toBe("阿青");
  expect(app.requests().length).toBe(0);
});
