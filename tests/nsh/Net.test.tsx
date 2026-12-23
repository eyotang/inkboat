import { open, test, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1100, height: 900 };
for (const [mode, net, total] of [
  ["删除", 2, 3],
  ["重写", 3, 4],
  ["覆盖", 1, 3],
  ["重开", 3, 4],
  ["切章", 3, 4],
] as const) {
  test("会话净增 " + mode, async () => {
    let a = await open("../../App.tsx", opts);
    await a.waitFor("尚未写入");
    await a.press("继续写作");
    await a.type("id:draft", "甲乙丙");
    if (mode === "覆盖") {
      await a.keyboard.press("mod+a");
      await a.paste("id:draft", { text: "丁" });
    } else if (mode === "重开") {
      await a.waitFor("已保存");
      a = await open("../../App.tsx", { ...opts, storage: a.storage() });
      await a.waitFor("已保存");
      await a.press("继续写作");
      await a.type("id:draft", "丁");
      await a.keyboard.press("backspace");
      await a.keyboard.press("backspace");
    } else if (mode === "切章") {
      await a.press("新建章节");
      await a.type("id:draft", "丁");
      await a.keyboard.press("backspace");
    } else {
      await a.keyboard.press("backspace");
      if (mode === "重写") await a.type("id:draft", "丁");
    }
    await a.waitFor("已保存");
    for (let round = 0; round < 2; round++) {
      if (round) {
        a = await open("../../App.tsx", { ...opts, storage: a.storage() });
        await a.waitFor("已保存");
        await a.press("继续写作");
      }
      await a.press("工具");
      const rows = a
        .texts()
        .filter((s) =>
          /^(今日概览|今日累计|今日 \d|本月累计|本月手写)/.test(s),
        );
      console.log(mode, round, net, total, rows);
      expect(a.shows("今日概览 · 共 " + net + " 字")).toBe(true);
      expect(
        rows.some(
          (t) =>
            t.startsWith("今日 " + net + " / 2000") &&
            t.includes("所选月 " + net + " /"),
        ),
      ).toBe(true);
      expect(
        rows.some((t) => t.startsWith("今日累计输入 " + total + " 字")),
      ).toBe(true);
      await a.press("上月");
      expect(a.texts().some((t) => t.startsWith("本月手写输入"))).toBe(false);
      await a.press("下月");
      expect(a.shows("今日概览 · 共 " + net + " 字")).toBe(true);
      expect(a.storage()["library.v1"]).toBe(a.storage()["library.v1.backup"]);
    }
  });
}
test("跨书分别统计净增和累计", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "甲乙丙");
  await a.keyboard.press("backspace");
  await a.waitFor("已保存");
  const lib = JSON.parse(a.storage()["library.v1"]);
  const other = JSON.parse(JSON.stringify(lib.books[0]));
  other.localBookId = ++lib.lastBookId;
  delete other.chapters[0].deductions;
  lib.books.push(other);
  const raw = JSON.stringify(lib);
  const b = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("工具");
  for (const [net, gross] of [
    [5, 6],
    [2, 3],
  ]) {
    const rows = b
      .texts()
      .filter((t) => /^(今日概览|今日累计|今日 \d|本月累计)/.test(t));
    console.log(rows);
    expect(b.shows("今日概览 · 共 " + net + " 字")).toBe(true);
    expect(
      rows.some((t) => t.startsWith("本月累计输入 " + gross + " 字")),
    ).toBe(true);
    if (net === 5) await b.press("范围 · 全部");
  }
});
test("工具切换不结算，七日趋势和来源分别展示", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "甲乙丙");
  await a.waitFor("已保存");
  await a.press("工具");
  await a.press("工具");
  await a.type("id:draft", "丁");
  await a.keyboard.press("backspace");
  await a.keyboard.press("backspace");
  await a.waitFor("已保存");
  await a.press("工具");
  await a.waitFor("近 7 天 · 其他输入 2 · 模型采纳 0");
  await a.waitFor("今日手写输入 4 · 粘贴 0 · 来源未明 0");
});
