import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { parseBookText } from "../../src/core/bookTransfer";

const options = { width: 1216, height: 780, platform: "macos" as const };
const source =
  "第一卷 北海\n第一章\n海面。\n第二章\n船帆。\n第二卷 南岛\n第一节\n礁石。";
const file = (name: string, body: string) => ({
  name,
  data: new TextEncoder().encode(body),
});

function fixture() {
  const data = initial();
  data.books[0].name = "原稿";
  data.books[0].chapters[0].body = "保留本书";
  const other = parseBookText("船桨.txt", source).book;
  other.localBookId = 2;
  other.notes = "内部资料";
  other.profile!.intro = "海上短篇";
  other.cards = [
    { kind: "角色", title: "甲板上的人", content: "船匠", removed: false },
  ];
  data.books.push(other);
  return { "library.v1": JSON.stringify(data) };
}

test("我的作品导入 TXT，预览不落盘，按卷章勾选并改书名简介，保存后打开写作", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("我的作品");
  await a.press("导入");
  await a.waitFor("导入作品");
  a.onPick(() => [file("远航.txt", source)]);
  await a.press("选择文件");
  await a.waitFor("已选择 · 远航.txt");
  await a.press("解析预览");
  await a.waitFor("识别到 3 章，2 卷");
  expect(a.storage()["library.v1"]).toBe(undefined);
  await a.press("预览章节 1");
  await a.waitFor("海面。");
  await a.press("不分章");
  await a.waitFor("识别到 1 章，1 卷");
  await a.press("自动分章");
  await a.type("id:transferTitle", "记");
  await a.type("id:transferIntro", "故事发生在海上。");
  await a.press("清空选择");
  await a.press("id:transferVolume-0");
  await a.press("id:transferChapter-1");
  await a.waitFor("已选 1 卷 · 1 章 · 3 字");
  await a.press("确认导入");
  await a.waitFor("导入完成");
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.books.length).toBe(1);
  expect(saved.books[0].name).toBe("远航记");
  expect(saved.books[0].profile.intro).toBe("故事发生在海上。");
  expect(saved.books[0].volumeNames).toEqual(["第一卷 北海"]);
  expect(saved.books[0].chapters.length).toBe(1);
  await a.press("打开写作");
  expect(a.value("id:draft")).toBe("海面。");
  expect(a.requests().length).toBe(0);
});

test("书目选定另一部书导出 TXT、选章与单书 JSON，既有稿件与当前书不变", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: fixture(),
    width: 500,
    height: 475,
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.type("id:findBooks", "船桨");
  await a.press("导出作品");
  await a.waitFor("当前作品 · 船桨");
  await a.press("开始导出");
  await a.press("复制导出内容");
  expect(
    a.clipboard()!.startsWith("书名：船桨\n简介：海上短篇\n\n第一卷 北海"),
  ).toBe(true);
  expect(a.clipboard()!.includes("内部资料")).toBe(false);
  await a.press("选章导出");
  await a.press("id:transferVolume-0");
  await a.press("开始导出");
  await a.press("复制导出内容");
  expect(a.clipboard()).toBe("第二卷 南岛\n\n第一节\n\n礁石。\n");
  await a.press("JSON");
  await a.press("开始导出");
  await a.press("复制导出内容");
  const transfer = JSON.parse(a.clipboard()!);
  expect(transfer.book.title).toBe("船桨");
  expect(transfer.reference.characters[0].name).toBe("甲板上的人");
  expect(transfer.inkboat.notes).toBe("内部资料");
  expect(transfer.chapters.length).toBe(3);
  await a.press("取消");
  await a.press("导入");
  a.onPick(() => [file("船桨.json", JSON.stringify(transfer))]);
  await a.press("选择文件");
  await a.press("解析预览");
  await a.waitFor("识别到 3 章，2 卷");
  expect(a.value("id:transferTitle")).toBe("船桨");
  await a.press("确认导入");
  await a.waitFor("导入完成");
  const data = JSON.parse(a.storage()["library.v1"]);
  expect(data.index).toBe(0);
  expect(data.books.length).toBe(3);
  expect(data.books[0].chapters[0].body).toBe("保留本书");
  expect(data.books[1].localBookId === data.books[2].localBookId).toBe(false);
  expect(data.books[2].cards.length).toBe(1);
  expect(data.books[2].profile.intro).toBe("海上短篇");
  expect(a.requests().length).toBe(0);
});

test("选取失败、拖入链接、错误 JSON 和取消均不写入书库或保留旧预览", async () => {
  const storage = fixture();
  const a = await open("../../App.tsx", { ...options, storage });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.press("导入");
  a.onPick(() => [file("旧稿.txt", "第一章\n未提交")]);
  await a.press("选择文件");
  await a.press("解析预览");
  await a.waitFor("导入预览");
  await a.dropFiles("id:bookDrop", ["https://example.invalid/a.txt"]);
  await a.waitFor("请一次选择一个本地 TXT 或单书 JSON 文件");
  expect(a.texts().includes("导入预览")).toBe(false);
  a.onPick(() => [file("整库.JSON", storage["library.v1"])]);
  await a.press("选择文件");
  await a.press("解析预览");
  await a.waitFor(
    "无法读取砚舟单书 JSON，请检查版本、分卷、正文和参考数据归属",
  );
  await a.keyboard.press("escape");
  await a.waitFor("找到 2 部作品");
  await a.press("导入");
  expect(a.texts().includes("导入预览")).toBe(false);
  await a.press("关闭");
  expect(a.storage()["library.v1"]).toBe(storage["library.v1"]);
  expect(a.requests().length).toBe(0);
});

test("章节预览识别 UTF-16 和 GBK 中文 TXT", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("我的作品");
  await a.press("导入");
  for (const [name, bytes] of [
    ["海.txt", [0xff, 0xfe, 0x2d, 0x4e, 0x87, 0x65]],
    ["城.txt", [0xd6, 0xd0, 0xce, 0xc4]],
  ] as const) {
    a.onPick(() => [{ name, data: new Uint8Array(bytes) }]);
    await a.press("选择文件");
    await a.press("解析预览");
    await a.press("预览章节 1");
    await a.waitFor("中文");
  }
  expect(a.requests().length).toBe(0);
});

test("砚舟默认保留扉页，主动提取简介可切回原文，用户编辑不被覆盖", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("我的作品");
  await a.press("导入");
  a.onPick(() => [
    file("原稿.txt", "书名：归航\n简介：北海。\n\n第一卷 序\n第一章\n潮声。"),
  ]);
  await a.press("选择文件");
  await a.waitFor("已选择 · 原稿.txt");
  await a.press("解析预览");
  await a.waitFor("识别到 2 章，2 卷");
  expect(a.value("id:transferTitle")).toBe("原稿");
  await a.press("提取书名简介");
  await a.waitFor("识别到 1 章，1 卷");
  expect(a.value("id:transferTitle")).toBe("归航");
  expect(a.value("id:transferIntro")).toBe("北海。");
  await a.type("id:transferTitle", "记");
  await a.press("保留原文扉页");
  expect(a.value("id:transferTitle")).toBe("归航记");
  await a.press("确认导入");
  await a.waitFor("导入完成");
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.chapters[0].body).toBe("书名：归航\n简介：北海。");
  expect(b.chapters[1].body).toBe("潮声。");
});

test("预览先显示十二章，展开选取第十三章后不会夹带未勾选的分卷", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("我的作品");
  await a.press("导入");
  const txt = [
    "第一卷",
    ...Array.from({ length: 12 }, (_, i) => "第" + (i + 1) + "章\n岸"),
    "第二卷",
    "第一章",
    "归人。",
  ].join("\n");
  a.onPick(() => [file("归来.txt", txt)]);
  await a.press("选择文件");
  await a.waitFor("已选择 · 归来.txt");
  await a.press("解析预览");
  await a.waitFor("仅展示前 12 章");
  expect(a.shows("id:transferChapter-12")).toBe(false);
  await a.press("清空选择");
  await a.press("显示更多章节");
  await a.press("id:transferChapter-12");
  await a.waitFor("已选 1 卷 · 1 章 · 3 字");
  await a.press("确认导入");
  await a.waitFor("导入完成");
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.volumeNames).toEqual(["第二卷"]);
  expect(b.chapters.map((c: { body: string }) => c.body)).toEqual(["归人。"]);
});
