import { open, test, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1100, height: 900 };
test("组词未提交时阻止关窗，取消后输入汉字并立即关窗重开", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "一");
  await app.compose("id:draft", "er");
  expect(app.value("id:draft")).toBe("一");
  await app.window("main").pressClose();
  await app.waitFor("请先完成或取消输入法组词，再关闭");
  await app.compose("id:draft", "");
  await app.press("继续编辑");
  await app.type("id:draft", "二");
  await app.window("main").pressClose();
  expect(app.windowIds().length).toBe(0);
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("一二");
});
test("退出请求等待主副一致", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "离港");
  await app.quitRequest();
  expect(app.quit()).toBe(true);
  expect(app.storage()["library.v1"]).toBe(app.storage()["library.v1.backup"]);
});
for (const choice of ["主", "副"])
  test("无目录冲突保留双份并重开 " + choice, async () => {
    const raw = (body: string) =>
      JSON.stringify({
        index: 0,
        books: [
          {
            name: "同名",
            notes: "",
            index: 0,
            chapters: [{ title: "同章", body, history: [] }],
          },
        ],
      });
    const a = await open("../../App.tsx", {
      ...opts,
      storage: { "library.v1": raw("主稿"), "library.v1.backup": raw("副稿") },
    });
    await a.waitFor("主副内容冲突，已禁止写入");
    expect(a.shows("继续写作")).toBe(false);
    await a.press("合并并使用" + choice + "稿");
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.type("id:draft", "续");
    await a.waitFor("已保存");
    const data = a.storage();
    expect(data["library.v1"]).toBe(data["library.v1.backup"]);
    const rows = JSON.parse(data["library.v1"]).books;
    expect(rows.length).toBe(2);
    expect(rows[1].chapters[0].body).toBe(choice === "主" ? "副稿" : "主稿");
    const next = await open("../../App.tsx", { ...opts, storage: data });
    await next.waitFor("已保存");
    await next.press("继续写作");
    expect(next.value("id:draft")).toBe(choice + "稿续");
  });
