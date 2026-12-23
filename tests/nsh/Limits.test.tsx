import { defaults } from "../../src/core/library";
import { expect, open, test } from "nsh/test";
const opts = { platform: "macos" as const, width: 756, height: 475 };
const volume = (token: string, n = 1) => {
  const item = (title: string) => ({
    index: 0,
    name: title,
    notes: "",
    chapters: [
      { title: "渡口", body: token.repeat(n), history: [token + "旧"] },
    ],
  });
  return JSON.stringify({
    index: 0,
    preferences: { ...defaults, fontSize: token === "甲" ? 21 : 23 },
    books: [item(token + "书")],
    trash: [{ book: item(token + "废"), position: 0 }],
  });
};
test("无目录双库双回收站按副稿偏好重开两书独立续写", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": volume("甲"), "library.v1.backup": volume("乙") },
  });
  await a.press("合并并使用副稿");
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.type("id:draft", "续二");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "甲书");
  await a.keyboard.press("enter");
  await a.type("id:draft", "续一");
  await a.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("甲续一");
  const s = next.storage();
  expect(s["library.v1"]).toBe(s["library.v1.backup"]);
  const data = JSON.parse(s["library.v1"]);
  expect(data.preferences.fontSize).toBe(23);
  for (const [i, key] of ["乙", "甲"].entries()) {
    const row = data.books[i],
      bin = data.trash[i].book;
    console.log(
      "reopen",
      row.localBookId,
      row.chapters[0].body,
      bin.localBookId,
      bin.name,
      data.preferences.fontSize,
    );
    expect(row.chapters[0].body).toBe(key + (i ? "续一" : "续二"));
    expect(bin.name).toBe(key + "废");
    expect(bin.chapters[0].history[0]).toBe(key + "旧");
  }
});
test("无目录超限合并保留主副全文且继续锁定", async () => {
  const x = volume("甲", 350000),
    y = volume("乙", 350000);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": x, "library.v1.backup": y },
  });
  await a.waitFor("主副内容冲突，已禁止写入");
  await a.press("合并并使用主稿");
  await a.waitFor("保留冲突文件失败，已禁止写入。请检查空间及文件内容后重试");
  expect(a.shows("继续写作")).toBe(false);
  expect(a.storage()["library.v1"] === x).toBe(true);
  expect(a.storage()["library.v1.backup"] === y).toBe(true);
  console.log("both intact", x.length, y.length);
});
