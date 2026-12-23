import { open, test, expect } from "nsh/test";
test("同名单书包两次追加独立编号与历史，重启后原稿不变", async () => {
  const opts = { width: 1140, height: 810, platform: "macos" as const };
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "甲");
  await a.press("历史");
  await a.press("留存版本");
  await a.press("收起历史");
  await a.type("id:draft", "乙");
  await a.press("工具");
  await a.press("导出砚舟单书 JSON");
  expect(JSON.parse(a.value("id:transfer")!).book.id).toBe(1);
  for (let i = 0; i < 2; i++) {
    await a.press("追加导入");
    await a.waitFor("已保存");
  }
  await a.press("工具");
  await a.type("id:draft", "丙");
  await a.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("甲乙丙");
  const rows = JSON.parse(next.storage()["library.v1"]).books;
  expect(rows.length).toBe(3);
  for (let i = 0; i < 3; i++) {
    const b = rows[i],
      c = b.chapters[0];
    console.log(b.localBookId, b.name, c.title, c.body, c.history);
    expect(b.localBookId).toBe(i + 1);
    expect(c.body).toBe(i === 2 ? "甲乙丙" : "甲乙");
    expect(c.history.includes("甲")).toBe(true);
  }
});
