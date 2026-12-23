import { open, expect, test } from "nsh/test";
import { initial, book } from "../../src/core/library";
async function setup(auto = true, fail = false, minutes = 10) {
  const data = initial();
  data.books[0].name = "春日";
  data.books[0].chapters[0].body = "雨停";
  Object.assign(data.preferences, {
    autoBackup: auto,
    copies: 3,
    minutes,
    archiveDir: "稿件",
  });
  const raw = JSON.stringify(data);
  return open("../ChapterSnapshotsHarness.tsx", {
    width: 1440,
    height: 900,
    platform: "macos",
    network: {},
    storage: {
      "editor.preferences": JSON.stringify(data.preferences),
      "library.v1": raw,
      "library.v1.backup": raw,
      "probe.throw": fail ? "1" : "",
    },
  });
}
test("周期备份原有文稿，未修改时不再轮换，退出捕获最新输入", async () => {
  const a = await setup();
  await a.waitFor("已保存");
  await a.waitUntil(() => !!a.storage()["probe.1"]);
  const { folder, copies, batch } = JSON.parse(a.storage()["probe.1"]);
  expect(folder).toBe("稿件");
  expect(copies).toBe(3);
  expect(batch.chapters[0].textContent).toBe("雨停");
  await a.wait(870);
  expect(a.storage()["probe.n"]).toBe("1");
  await a.press("继续写作");
  await a.type("id:draft", "。");
  await a.window("main").pressClose();
  expect(a.windowIds().length).toBe(0);
  const saved = a.storage();
  const last = JSON.parse(saved["probe." + saved["probe.n"]]).batch;
  expect(last.chapters[0].chapterId).toBe(batch.chapters[0].chapterId);
  expect(last.chapters[0].textContent.includes("。")).toBe(true);
  expect(
    JSON.parse(saved["/模拟/inkboat-library.json"]).books[0].chapters[0].body,
  ).toBe(last.chapters[0].textContent);
});
test("关闭自动备份后不定时写入，也不在退出写入", async () => {
  const a = await setup(false);
  await a.waitFor("已保存");
  await a.wait(750);
  await a.window("main").pressClose();
  expect(a.windowIds().length).toBe(0);
  expect(a.storage()["probe.n"] || "").toBe("");
});
test("退出备份失败可继续编辑，主副本仍然存在", async () => {
  const a = await setup(true, true);
  await a.waitFor("已保存");
  await a.window("main").pressClose();
  await a.waitFor("书库已保存，部分砚舟备份写入失败。可重试或继续退出");
  await a.press("继续编辑");
  expect(a.windowIds().length).toBe(1);
  expect(a.storage()["/模拟/inkboat-library.json"]).toBe(
    a.storage()["/模拟/inkboat-recovery.json"],
  );
});

for (const editor of [false, true])
  test(
    editor
      ? "写作页立即备份只提交当前书的砚舟文件"
      : "首页立即备份覆盖书架所有作品",
    async () => {
      const data = initial();
      data.books[0].name = "秋水";
      data.books.push({ ...book(2), name: "长天", localBookId: 2 });
      data.lastBookId = 2;
      data.preferences.desktopExtras = true;
      data.preferences.autoBackup = false;
      const raw = JSON.stringify(data);
      const a = await open("../ChapterSnapshotsHarness.tsx", {
        width: 1512,
        height: 875,
        platform: "macos",
        network: {},
        storage: {
          "editor.preferences": JSON.stringify(data.preferences),
          "library.v1": raw,
          "library.v1.backup": raw,
        },
      });
      await a.waitFor("已保存");
      if (editor) {
        await a.press("继续写作");
        await a.keyboard.press("mod+k");
        await a.type("id:globalQuery", "设置");
        await a.keyboard.press("enter");
      } else await a.press("设置");
      await a.press("id:settings-sync");
      await a.press("id:sync-now");
      await a.waitUntil(() =>
        a.texts().some((t) => t.includes("文件备份 1 ·")),
      );
      expect(a.storage()["probe.n"]).toBe(editor ? "1" : "2");
      expect(JSON.parse(a.storage()["probe.1"]).batch.bookTitle).toBe("秋水");
      if (!editor)
        expect(JSON.parse(a.storage()["probe.2"]).batch.bookTitle).toBe("长天");
      expect(
        JSON.parse(a.storage()["/模拟/inkboat-auto-0.json"]).books.length,
      ).toBe(2);
    },
  );
for (const minutes of [10, 20, 30])
  test("自动周期不少于配置的 " + minutes + " 分钟（加速）", async () => {
    const a = await setup(true, false, minutes);
    await a.waitUntil(() => !!a.storage()["probe.1"]);
    const row = JSON.parse(a.storage()["probe.1"]);
    console.log("timer", minutes, "x 35ms", row.elapsed);
    expect(row.elapsed >= minutes * 35).toBe(true);
    expect(row.batch.chapters.length).toBe(1);
  });
