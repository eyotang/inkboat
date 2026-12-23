import { expect, open, test } from "nsh/test";
test("写作和切换章节", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "春风");
  await app.waitFor("已保存");
  await app.press("role:button[新建章节]");
  await app.waitFor("第2章");
  await app.press("第1章");
  await app.waitFor("春风");
});
test("替换后恢复", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "春风");
  await app.press("替换");
  await app.type("id:find", "春");
  await app.type("id:replacement", "秋");
  await app.press("role:button[本章替换]");
  expect(app.value("id:draft")).toBe("秋风");
  await app.press("历史");
  await app.press("role:button[恢复上版]");
  await app.press("确认恢复");
  await app.waitFor("春风");
});
test("作品隔离", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "旧稿");
  await app.press("书架");
  await app.press("role:button[新建作品]");
  await app.press("设定");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "新稿");
  await app.press("书架");
  await app.press("作品 1");
  await app.waitFor("旧稿");
});
test("窄窗导航与版本恢复", async () => {
  const app = await open("../../App.tsx", {
    width: 390,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "一");
  await app.press("目录");
  await app.press("返回写作");
  await app.press("历史");
  expect(app.enabled("role:button[恢复上版]")).toBe(false);
  await app.press("留存版本");
  await app.press("收起历史");
  await app.type("id:draft", "二");
  await app.press("历史");
  await app.press("恢复上版");
  await app.press("确认恢复");
  expect(app.value("id:draft")).toBe("一");
  await app.press("工具");
  await app.press("导出 JSON");
  await app.press("追加导入");
  await app.waitFor("已追加作品，未覆盖原稿");
});
test("冷启动和主数据损坏恢复", async () => {
  const app = await open("../../App.tsx", { width: 1100 });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "重启稿");
  await app.waitFor("已保存");
  const storage = app.storage();
  const next = await open("../../App.tsx", { width: 1100, storage });
  await next.press("继续写作");
  await next.waitFor("重启稿");
  const recovered = await open("../../App.tsx", {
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
  const app = await open("../../App.tsx", {
    width: 900,
    storage: { [key + ".backup"]: copy },
  });
  await app.press("继续写作");
  await app.waitFor("恢复原稿");
  const broken = await open("../../App.tsx", {
    width: 900,
    storage: { [key]: "{", [key + ".backup"]: "!" },
  });
  await broken.waitFor("读取失败，已禁止写入");
  expect(broken.shows("继续写作")).toBe(false);
  await broken.keyboard.press("mod+s");
  expect(broken.storage()[key + ".backup"]).toBe("!");
  expect(broken.storage()[key]).toBe("{");
});
test("非法备份不替换作品", async () => {
  const app = await open("../../App.tsx", { width: 1000, height: 800 });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "仍在");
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
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 780,
    platform: "macos",
    storage,
  });
  await app.waitFor("仅有主稿，副本写入失败，请重试保存");
  expect(app.shows("已保存")).toBe(false);
  await app.press("继续写作");
  await app.press("新建章节");
  await app.type("text:开始创作，或按快捷键召唤 AI...", "尾");
  await app.waitFor("主文件已写入，副本写入失败");
  const saved = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(saved.chapters.length).toBe(101);
  expect(saved.index).toBe(100);
  expect(saved.chapters[100].title).toBe("第101章");
  expect(saved.chapters[100].body).toBe("尾");
  expect(
    chapters.every(
      (c, i) =>
        saved.chapters[i].title === c.title && saved.chapters[i].body === c.body,
    ),
  ).toBe(true);
  const next = await open("../../App.tsx", { width: 1100, storage: app.storage() });
  await next.press("继续写作");
  await next.waitFor("本章 1 字 · 全书 1000001 字");
  expect(next.value("id:draft")).toBe("尾");
});
for (const width of [900, 1280]) {
  test("续写与输入法组合 " + width, async () => {
    const app = await open("../../App.tsx", {
      width,
      height: 760,
      platform: "macos",
    });
    await app.waitFor("尚未写入");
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
test("文件选择追加和统计范围切换", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 800,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  const raw = JSON.stringify({
    index: 0,
    books: [
      {
        name: "合成书",
        index: 0,
        notes: "",
        chapters: [{ title: "章", body: "合成", history: [] }],
      },
    ],
  });
  app.onPick(() => [
    { name: "copy.json", data: new TextEncoder().encode(raw) },
  ]);
  await app.press("选择旧库或 JSON");
  await app.waitFor("已解析，请点追加导入确认");
  await app.press("追加导入");
  await app.waitFor("已追加作品，未覆盖原稿");
  await app.press("上月");
  await app.press("下月");
  await app.press("范围 · 全部");
  await app.waitFor("范围 · 本书");
});
test("原生富文本标题保存与重开", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 800,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "甲\n乙");
  await app.press("工具");
  await app.press("富文本排版");
  await app.press("二级标题");
  await app.press("完成排版");
  await app.waitFor("已保存");
  const c = JSON.parse(app.storage()["library.v1"]).books[0].chapters[0];
  expect(c.body).toBe("甲\n乙");
  expect(c.formatted.doc.content[0].type).toBe("heading");
  await app.press("工具");
  await app.press("富文本排版");
  await app.press("完成排版");
  await app.waitFor("已保存");
});
test("排版快照按序号恢复、导出和重启", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 800,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "甲乙");
  await app.press("工具");
  await app.press("富文本排版");
  await app.press("二级标题");
  await app.press("完成排版");
  await app.press("历史");
  await app.press("留存版本");
  await app.press("收起历史");
  await app.type("id:draft", "丙");
  await app.press("历史");
  await app.press("留存版本");
  await app.type("id:versionIndex", "2");
  await app.press("恢复所选版本");
  await app.press("确认恢复");
  await app.waitFor("已保存");
  await app.press("工具");
  await app.press("导出 JSON");
  const c = JSON.parse(app.value("id:transfer")!).books[0].chapters[0];
  expect(c.body).toBe("甲乙");
  // A restore records the displaced draft independently of the manual version.
  expect(c.history.join("|")).toBe("甲乙丙|甲乙丙|甲乙|甲乙");
  expect(c.versionMeta[0].remark).toBe("历史恢复前快照");
  expect(c.versionMeta[1].remark).toBe("手动快照");
  expect(c.formats[3]).toBe(null);
  expect(c.formats[2].doc.content[0].type).toBe("heading");
  expect(c.formats[1].doc.content[0].type).toBe("heading");
  expect(c.formats[0].doc.content[0].type).toBe("heading");
  expect(c.formats.length).toBe(c.history.length);
  expect(c.rich.content[0].type).toBe("heading");
  const next = await open("../../App.tsx", { width: 1100, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.press("富文本排版");
  await next.press("完成排版");
  await next.press("工具");
  await next.press("导出 JSON");
  const restored = JSON.parse(next.value("id:transfer")!).books[0].chapters[0];
  expect(restored.body).toBe("甲乙");
  expect(JSON.stringify(restored.history)).toBe(JSON.stringify(c.history));
  expect(restored.rich.content[0].type).toBe("heading");
});
test("无目录大稿失败提示与重试保护", async () => {
  const chapters = Array.from({ length: 210 }, (_, i) => ({
    title: "章" + i,
    body: "稿".repeat(10000),
    history: [],
  }));
  const raw = JSON.stringify({
    index: 0,
    books: [{ name: "合成", index: 0, notes: "", chapters }],
  });
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 780,
    platform: "macos",
    storage: { "library.v1": raw },
  });
  await app.waitFor("仅有主稿，副本写入失败，请重试保存");
  expect(app.shows("已保存")).toBe(false);
  await app.press("继续写作");
  await app.press("新建章节");
  await app.type("id:draft", "尾");
  await app.waitFor("保存失败，请复制备份");
  await app.waitFor(
    "无文件目录，主库和副本共用 5 MB。请通过工具导出 JSON，退出前复制到安全位置。",
  );
  await app.press("重试保存");
  await app.waitFor("保存失败，请复制备份");
  expect(app.storage()["library.v1"] === raw).toBe(true);
  expect(app.value("id:draft")).toBe("尾");
});

for (const names of [[], ["空卷", "卷乙"]]) {
  test("空书往返首次编辑 " + names.length, async () => {
    const app = await open("../../App.tsx", {
      width: 1100,
      height: 780,
      platform: "macos",
    });
    await app.waitFor("尚未写入");
    await app.press("继续写作");
    await app.press("工具");
    const raw = JSON.stringify({
      version: 1,
      book: { id: 5, title: "空书" },
      volumes: names.map((title, id) => ({ title, id })),
      chapters: [],
    });
    app.onPick(() => [
      { name: "empty.json", data: new TextEncoder().encode(raw) },
    ]);
    await app.press("选择旧库或 JSON");
    await app.waitFor("已解析，请点追加导入确认");
    await app.press("追加导入");
    await app.waitFor("已保存");
    const next = await open("../../App.tsx", {
      width: 1100,
      height: 780,
      storage: app.storage(),
    });
    await next.waitFor("已保存");
    await next.press("继续写作");
    await next.press("工具");
    await next.press("导出砚舟单书 JSON");
    const payload = JSON.parse(next.value("id:transfer")!);
    expect(payload.volumes.length).toBe(names.length);
    expect(payload.chapters.length).toBe(0);
    await next.press("工具");
    await next.type("id:draft", "开篇");
    await next.waitFor("已保存");
    const restored = JSON.parse(next.storage()["library.v1"]);
    expect(restored.books.length).toBe(1);
    const b = restored.books[0];
    expect(b.chapters.length).toBe(1);
    expect(b.chapters[0].volume).toBe(names[0] ?? "第一卷");
    expect(b.chapters[0].body).toBe("开篇");
  });
}
test("独立空卷建章、全书替换二次确认和单章恢复", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 800,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "旧稿甲");
  await app.press("工具");
  await app.type("id:volumeName", "卷乙");
  await app.press("新建空卷");
  await app.waitFor("已建立空卷");
  await app.press("在空卷新建章节 · 卷乙");
  await app.type("id:draft", "旧稿乙");
  await app.press("替换");
  await app.type("id:find", "旧稿");
  await app.type("id:replacement", "新稿");
  await app.press("全书替换");
  await app.waitFor("确认全书替换");
  expect(app.texts().join("").includes("2 个章节")).toBe(true);
  expect(app.value("id:draft")).toBe("旧稿乙");
  await app.press("确认替换");
  await app.waitFor("已保存");
  const chapters = JSON.parse(app.storage()["library.v1"]).books[0].chapters;
  expect(chapters[0].body).toBe("新稿甲");
  expect(chapters[1].body).toBe("新稿乙");
  await app.press("历史");
  await app.press("恢复上版");
  await app.press("确认恢复");
  await app.waitFor("已保存");
  expect(app.value("id:draft")).toBe("旧稿乙");
});
test("TXT 预检追加、词库与速记，专注退出保留正文", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 800,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  const body = "甲\n海风，海风";
  app.onPick(() => [
    { name: "渡口.txt", data: new TextEncoder().encode(body) },
  ]);
  await app.press("导入 TXT（UTF-8 单章）");
  await app.waitFor("已解析，请点追加导入确认");
  await app.press("追加导入");
  await app.waitFor("已追加作品，未覆盖原稿");
  await app.type("id:terms", "海风，海风");
  await app.type("id:jot", "甲板");
  await app.press("检测本章");
  await app.waitFor("海风 × 2 · 首见第 2 行");
  await app.press("字号增大");
  await app.waitFor("正文字号 17 · 行高 31");
  await app.press("行高增大");
  await app.waitFor("正文字号 17 · 行高 33");
  await app.press("专注写作");
  expect(app.value("id:draft")).toBe(body);
  await app.press("退出专注");
  await app.waitFor("已保存");
  const saved = JSON.parse(app.storage()["library.v1"]);
  expect(saved.books.length).toBe(1);
  expect(saved.books[0].name).toBe("渡口");
  expect(saved.books[0].jot).toBe("甲板");
  expect(saved.preferences.fontSize).toBe(17);
  expect(saved.preferences.lineHeight).toBe(33);
  expect(saved.preferences.fontLineHeight).toBe(0);
});
test("聚焦正文时主修饰键查找和保存", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 920,
    height: 760,
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "合成快捷键");
  await app.waitFor("已保存");
  await app.keyboard.press("mod+f");
  await app.waitFor("本章替换");
  await app.keyboard.press("mod+s");
  await app.waitFor("保存中");
  await app.waitFor("已保存");
  expect(
    JSON.parse(app.storage()["library.v1"]).books[0].chapters[0].body,
  ).toBe("合成快捷键");
});
test("书架分组、封面与回收站冷启动恢复", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 840,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "甲书正文");
  await app.press("书架");
  await app.press("新建作品");
  await app.press("设定");
  await app.type("id:draft", "乙书正文");
  await app.press("书架");
  await app.press("管理书架");
  await app.type("id:shelfGroup", "系列甲");
  await app.press("加入分组");
  await app.waitFor("当前作品分组 · 系列甲");
  app.onPick(() => [{ name: "cover.png", data: new Uint8Array([1, 2]) }]);
  await app.press("选择封面");
  await app.waitFor("请选择不超过 2 MB 的 PNG 或 JPEG 图片");
  await app.press("移入回收站");
  await app.press("确认移入回收站");
  await app.waitFor("已移入回收站");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    width: 1100,
    height: 840,
    storage: app.storage(),
  });
  await next.waitFor("上次写到");
  await next.press("管理书架");
  await next.press("恢复作品 · 作品 2");
  await next.waitFor("当前作品分组 · 系列甲");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("乙书正文");
  await next.waitFor("已保存");
  const data = JSON.parse(next.storage()["library.v1"]);
  expect(data.books[0].chapters[0].body).toBe("甲书正文");
  expect(data.trash.length).toBe(0);
});
