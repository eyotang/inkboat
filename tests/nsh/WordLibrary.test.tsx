import { editingBook } from "../editingBook";
import { open, test, expect } from "nsh/test";
import { initial, decode, book } from "../../src/core/library";
import type { Card } from "../../src/core/cards";

const demo: Card[] = [
  {
    kind: "角色",
    title: "林远",
    content: "隐私设定",
    character: { aliases: ["阿远", "远哥"] },
    removed: false,
  },
  { kind: "设定", title: "西渡口", content: "宫殿", removed: false },
  { kind: "词库", title: "林远", content: "旧笔记", removed: false },
  { kind: "词库", title: "船长", content: "", removed: false },
  { kind: "角色", title: "不显示", content: "", removed: true },
];
const options = {
  width: 1340,
  height: 860,
  platform: "macos" as const,
  clock: {},
};
async function desk(cards = demo, width = 1340) {
  const library = initial(),
    owner = library.books[0];
  owner.name = "渡口";
  owner.cards = cards;
  const other = book(2);
  other.name = "别的书";
  other.localBookId = 2;
  other.cards = [
    { kind: "词库", title: "别书词条", content: "", removed: false },
  ];
  library.books.push(other);
  library.lastBookId = 2;
  const raw = JSON.stringify(library);
  const a = await open("../../App.tsx", {
    ...options,
    width,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type App = Awaited<ReturnType<typeof desk>>;
async function saved(a: App) {
  await a.wait(520);
  return decode(a.storage()["library.v1"]!);
}
test("本书角色、别名、设定与自定义合并，拼音或首字母可查，角色与设定只读", async () => {
  const a = await desk();
  await a.press("id:rail-词库");
  await a.waitFor("本书词库");
  await a.waitFor("5 个词条");
  expect(a.shows("自定义 · 角色")).toBe(true);
  expect(a.shows("对应角色：林远")).toBe(true);
  expect(a.shows("删除西渡口")).toBe(false);
  expect(a.shows("修改阿远")).toBe(false);
  expect(a.shows("别书词条")).toBe(false);
  expect(a.shows("不显示")).toBe(false);
  await a.type("id:wordLibrarySearch", "Xi du K");
  await a.waitFor("1 个匹配词条");
  expect(a.shows("西渡口")).toBe(true);
  await a.press("清空词条搜索");
  await a.type("id:wordLibrarySearch", "ay");
  await a.waitFor("阿远");
  expect(a.shows("林远")).toBe(false);
  await a.type("id:wordLibrarySearch", "zzz");
  await a.waitFor("没有匹配的词条");
  expect(a.requests().length).toBe(0);
});
test("新增、判重、修改、删除自定义词条保留备注和来源，原稿不变", async () => {
  const a = await desk();
  await a.press("id:rail-词库");
  await a.waitFor("id:wordLibraryAdd");
  await a.press("id:wordLibraryAdd");
  await a.type("id:wordLibraryDraft", " 旧渡口 ");
  await a.press("保存词条");
  await a.waitFor("6 个词条");
  await a.press("id:wordLibraryAdd");
  await a.type("id:wordLibraryDraft", "旧渡口");
  await a.press("保存词条");
  await a.waitFor("词条已存在");
  await a.keyboard.press("escape");
  expect(a.shows("id:wordLibraryDraft")).toBe(false);
  await a.press("修改林远");
  await a.waitFor("修改词条");
  expect(a.value("id:wordLibraryDraft")).toBe("林远");
  await a.clear("id:wordLibraryDraft");
  await a.type("id:wordLibraryDraft", "阿远");
  await a.keyboard.press("enter");
  await a.waitFor("自定义 · 别名");
  await a.press("删除阿远");
  await a.waitFor("阿远");
  const data = await saved(a);
  const owner = data.books[0];
  expect(owner.cards[2].title).toBe("阿远");
  expect(owner.cards[2].content).toBe("旧笔记");
  expect(owner.cards[2].removed).toBe(true);
  expect(owner.cards[0].character?.aliases?.join()).toBe("阿远,远哥");
  expect(owner.cards.at(-1)?.title).toBe("旧渡口");
  expect(owner.chapters[0].body).toBe("");
  expect(data.books[1].cards[0].title).toBe("别书词条");
  expect(a.requests().length).toBe(0);
});
test("快捷取词筛选后用方向键和回车替换选区，一步撤销且 Esc 退出不插入", async () => {
  const a = await desk();
  await a.type("id:draft", "原稿");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+shift+l");
  await a.waitFor("id:wordPickerSearch");
  await a.type("id:wordPickerSearch", "y");
  await a.waitFor("阿远");
  await a.keyboard.press("down");
  await a.keyboard.press("enter");
  expect(a.value("id:draft")).toBe("阿远");
  expect(a.shows("id:wordPickerSearch")).toBe(false);
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft")).toBe("原稿");
  await a.press("取词");
  await a.waitFor("id:wordPickerSearch");
  await a.keyboard.press("escape");
  expect(a.shows("id:wordPickerSearch")).toBe(false);
  expect(a.value("id:draft")).toBe("原稿");
  expect(a.requests().length).toBe(0);
});
test("空库可从正文选区添加，面板插入使用上一次光标位置", async () => {
  const a = await desk([]);
  await a.type("id:draft", "码头");
  await a.keyboard.press("mod+a");
  await a.press("id:bubble-更多");
  await a.press("加入常用词");
  await a.waitFor("已加入本书词库");
  await a.press("id:rail-词库");
  await a.waitFor("1 个词条");
  await a.type("id:draft", "等待");
  await a.press("插入码头");
  expect(a.value("id:draft")).toBe("等待码头");
  expect(a.requests().length).toBe(0);
});

test("窄窗工作流和普通编辑共享本书词库，搜索后直接选取，快捷取词限前五十项", async () => {
  const library = initial(),
    b = library.books[0];
  b.workflowModel = "fixture";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "灯塔",
    targetWords: "2000",
    chapterTargetWords: "1000",
    volumes: [{ title: "第一卷", summary: "旧港", chapterCount: 1 }],
  };
  b.chapters[0].prosePlan = {
    summary: "登上灯塔",
    detail: "大雾",
    expanded: true,
  };
  b.cards = Array.from({ length: 55 }, (_, i) => ({
    kind: "词库",
    title: "灯塔" + i,
    content: "",
    removed: false,
  }));
  const a = await open("../../App.tsx", {
    ...options,
    width: 585,
    height: 720,
    storage: { "library.v1": JSON.stringify(library) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("自动生文");
  await a.press("id:workflow-词库");
  await a.waitFor("55 个词条");
  expect(a.layout("id:wordLibrarySearch")?.clipped).toBe(false);
  await a.press("id:wordLibraryAdd");
  await a.type("id:wordLibraryDraft", "离岸");
  await a.press("保存词条");
  await a.waitFor("56 个词条");
  await a.press("id:workflowClose");
  await a.type("id:draft", "");
  await a.keyboard.press("mod+shift+l");
  await a.waitFor("id:wordPickerSearch");
  expect(a.shows("id:wordChoice-50")).toBe(false);
  await a.type("id:wordPickerSearch", "lian");
  await a.waitFor("离岸");
  await a.press("id:wordChoice-0");
  expect(a.value("id:draft")).toBe("离岸");
  expect((await saved(a)).books[0].cards.length).toBe(56);
  expect(a.requests().length).toBe(0);
});
test("取词快捷键只接受正文焦点，候选框内重复按键、查找及无匹配回车不改稿", async () => {
  const a = await desk();
  for (const field of ["bookSearch", "chapterTitle"]) {
    await a.type("id:" + field, "");
    await a.keyboard.press("mod+shift+l");
    expect(a.shows("id:wordPickerSearch")).toBe(false);
  }
  await a.type("id:draft", "潮水");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+shift+l");
  await a.waitFor("id:wordPickerSearch");
  await a.type("id:wordPickerSearch", "zzzz");
  await a.keyboard.press("mod+shift+l");
  await a.keyboard.press("mod+f");
  await a.keyboard.press("enter");
  expect(a.shows("id:find")).toBe(false);
  expect(a.value("id:wordPickerSearch")).toBe("zzzz");
  expect(a.value("id:draft")).toBe("潮水");
  await a.keyboard.press("escape");
  await a.keyboard.press("mod+f");
  await a.waitFor("id:find");
  expect(a.value("id:find")).toBe("潮水");
  await a.type("id:find", "。");
  await a.keyboard.press("mod+shift+l");
  expect(a.shows("id:wordPickerSearch")).toBe(false);
  expect(a.value("id:draft")).toBe("潮水");
});
test("多段正文连续取词、撤销和重做后仍可用快捷键引用原选区", async () => {
  const data = editingBook(),
    raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  const source = data.books[0].chapters[0].body;
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:formattedDraft");
  await a.type("id:draft", "");
  for (const key of ["mod+up", "shift+right", "shift+right", "mod+shift+l"])
    await a.keyboard.press(key);
  await a.waitFor("id:wordPickerSearch");
  await a.type("id:wordPickerSearch", "cy");
  await a.waitFor("岑野");
  await a.keyboard.press("enter");
  const revised = "岑野" + source.slice(2);
  await a.wait(100);
  expect(a.value("id:draft")).toBe(revised);
  for (const key of ["mod+z", "mod+shift+z", "mod+z"]) {
    await a.keyboard.press(key);
    await a.wait(100);
    expect(a.value("id:draft")).toBe(key === "mod+z" ? source : revised);
  }
  await a.keyboard.press("mod+l");
  await a.waitFor("共 2 字");
  await a.waitFor("第1章 回潮 · 第1段");
  expect(a.requests().length).toBe(0);
});
test("空正文或纯空格选区不会引用本章", async () => {
  const a = await desk();
  await a.type("id:draft", "");
  await a.keyboard.press("mod+l");
  await a.waitFor("未检测到可添加的内容");
  await a.wait(1900);
  expect(a.shows("未检测到可添加的内容")).toBe(false);
  await a.type("id:draft", "保留正文  ");
  await a.keyboard.press("shift+left");
  await a.keyboard.press("shift+left");
  await a.keyboard.press("mod+l");
  await a.waitFor("未检测到可添加的内容");
  expect(a.shows("id:miaobiPanel")).toBe(false);
  expect(a.requests().length).toBe(0);
});
