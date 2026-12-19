import { expect, open, test } from "nsh/test";
test("写作和切换章节", async () => {
  const app = await open("./App.tsx", {
    width: 1100,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.type("text:开始写作", "春风");
  await app.waitFor("已保存");
  await app.press("role:button[新建章节]");
  await app.waitFor("第2章");
  await app.press("第1章");
  await app.waitFor("春风");
});
test("替换后恢复", async () => {
  const app = await open("./App.tsx", {
    width: 1100,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.type("text:开始写作", "春风");
  await app.press("替换");
  await app.type("text:查找正文", "春");
  await app.type("text:替换为", "秋");
  await app.press("role:button[本章替换]");
  await app.waitFor("秋风");
  await app.press("历史");
  await app.press("role:button[恢复上版]");
  await app.waitFor("春风");
});
test("作品隔离", async () => {
  const app = await open("./App.tsx", {
    width: 1100,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.type("text:开始写作", "旧稿");
  await app.press("书架");
  await app.press("role:button[新建作品]");
  await app.press("设定");
  await app.type("text:开始写作", "新稿");
  await app.press("书架");
  await app.press("作品 1");
  await app.waitFor("旧稿");
});
test("窄窗导航与版本恢复", async () => {
  const app = await open("./App.tsx", {
    width: 390,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.type("text:开始写作", "一");
  await app.press("目录");
  await app.press("返回写作");
  await app.press("历史");
  await app.press("恢复上版");
  await app.press("工具");
  await app.press("导出 JSON");
  await app.press("追加导入");
  await app.waitFor("已追加作品，未覆盖原稿");
});
test("冷启动和主数据损坏恢复", async () => {
  const app = await open("./App.tsx", { width: 1100 });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.type("text:开始写作", "重启稿");
  await app.waitFor("已保存");
  const storage = app.storage();
  const next = await open("./App.tsx", { width: 1100, storage });
  await next.press("继续写作");
  await next.waitFor("重启稿");
  const recovered = await open("./App.tsx", {
    width: 1100,
    storage: { ...storage, "library.v1": "{" },
  });
  await recovered.waitFor("已恢复备份");
  await recovered.press("继续写作");
  await recovered.waitFor("重启稿");
});
test("无主记录时读副本，双损坏锁写", async () => {
  const key = "library.v1";
  const copy =
    '{"index":0,"books":[{"name":"旧","notes":"","chapters":[{"title":"旧","body":"恢复原稿","history":[]}],"index":0}]}';
  const app = await open("./App.tsx", {
    width: 900,
    storage: { [key + ".backup"]: copy },
  });
  await app.press("继续写作");
  await app.waitFor("恢复原稿");
  const broken = await open("./App.tsx", {
    width: 900,
    storage: { [key]: "{", [key + ".backup"]: "!" },
  });
  await broken.waitFor("读取失败，已禁止写入");
  await broken.press("继续写作");
  await broken.press("目录");
  await broken.press("新建章节");
  expect(broken.storage()[key]).toBe("{");
});
test("非法备份不替换作品", async () => {
  const app = await open("./App.tsx", { width: 1000, height: 800 });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.type("text:开始写作", "仍在");
  const before = app.storage()["library.v1"];
  await app.press("工具");
  await app.type("text:粘贴 JSON 或复制备份", "{");
  await app.press("追加导入");
  await app.waitFor("格式错误，未导入");
  expect(app.storage()["library.v1"]).toBe(before);
});
test("百万字书库载入和编辑", async () => {
  const chapters = Array.from({ length: 100 }, (_, i) => ({
    title: "章" + i,
    body: "稿".repeat(10000),
    history: [],
  }));
  const storage = {
    "library.v1": JSON.stringify({
      index: 0,
      books: [{ name: "合成", index: 0, notes: "", chapters }],
    }),
  };
  const app = await open("./App.tsx", {
    width: 1100,
    height: 780,
    platform: "macos",
    storage,
  });
  await app.waitFor("本地写作");
  await app.press("继续写作");
  await app.press("新建章节");
  await app.type("text:开始写作", "尾");
  await app.waitFor("已保存 · 副本写入失败");
  expect(
    JSON.parse(app.storage()["library.v1"]).books[0].chapters[1].body,
  ).toBe("尾");
  const next = await open("./App.tsx", { width: 1100, storage: app.storage() });
  await next.press("继续写作");
  await next.waitFor("本章 1 字 · 全书 1000001 字");
});
for (const width of [900, 1280]) {
  test("续写与输入法组合 " + width, async () => {
    const app = await open("./App.tsx", {
      width,
      height: 760,
      platform: "macos",
    });
    await app.waitFor("本地写作");
    await app.press("继续写作");
    await app.compose("id:draft", "jiang");
    expect(app.value("id:draft")).toBe("");
    await app.compose("id:draft", "");
    await app.type("id:draft", "江");
    await app.waitFor("已保存");
    await app.press("书架");
    await app.press("继续写作");
    expect(app.value("id:draft")).toBe("江");
  });
}
