import { expect, open, test } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
const opts = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  clock: {},
};
function fixture() {
  const data = initial(),
    b = data.books[0];
  b.volumeNames = ["第二卷", "第一卷", "间奏"];
  b.chapters = [
    {
      ...chapter(8),
      title: "第八章 海上",
      body: "灯火",
      history: ["旧日"],
      volume: "第二卷",
      created: 300,
      prosePlan: {
        summary: "开头",
        detail: "不改",
        expanded: true,
        planMeta: {
          source: "agent" as const,
          beats: ["旧拍"],
          characters: ["旅客"],
        },
      },
    },
    { ...chapter(3), body: "清晨", volume: "第二卷", created: 500 },
    { ...chapter(7), body: "旧友", volume: "第一卷", created: 200 },
    { ...chapter(4), body: "访客", volume: "第一卷", created: 100 },
  ];
  return data;
}
async function desk(data = fixture(), width = opts.width) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...opts,
    width,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  return a;
}
type App = Awaited<ReturnType<typeof desk>>;
async function saved(a: App) {
  await a.waitFor("已保存");
  return (JSON.parse(a.storage()["library.v1"]) as ReturnType<typeof initial>)
    .books[0];
}
test("新章聚焦并全选建议名，回车提交，双击取消，仅失焦提交真正更改", async () => {
  const a = await desk();
  await a.press("新建章节");
  await a.waitFor("id:directory-name");
  await a.wait(720);
  expect(a.layout("id:directory-name")?.clipped).toBe(false);
  expect(a.value("id:directory-name")).toBe("第九章");
  await a.type("id:directory-name", "营火");
  expect(a.value("id:directory-name")).toBe("营火");
  await a.keyboard.press("enter");
  expect(a.value("id:chapterTitle")).toBe("营火");
  await a.press("id:chapter-0");
  await a.press("id:chapter-0");
  await a.waitFor("id:directory-name");
  await a.wait(720);
  expect(a.layout("id:directory-name")?.clipped).toBe(false);
  await a.type("id:directory-name", "放弃");
  await a.keyboard.press("escape");
  expect(a.shows("id:directory-name")).toBe(false);
  expect(a.value("id:chapterTitle")).toBe("第八章 海上");
  await a.rightClick("id:chapter-2");
  await a.press("重命名");
  await a.type("id:directory-name", "灯塔");
  await a.keyboard.press("tab");
  const b = await saved(a);
  expect(b.chapters[2].title).toBe("灯塔");
  expect(b.index).toBe(0);
  expect(b.chapters[0].history[0]).toBe("旧日");
});
test("章菜单跨卷移动、简介与拍子保存，分卷名自动递增，重开保留卷纲", async () => {
  const a = await desk();
  await a.rightClick("id:chapter-0");
  await a.waitFor("编辑章节");
  await a.press("编辑章节");
  await a.press("id:section-volume-option-1");
  await a.clear("id:section-summary");
  await a.type("id:section-summary", "沿岸");
  await a.clear("id:section-beats");
  await a.type("id:section-beats", "上岸\n遇见旅客");
  await a.press("保存");
  let b = await saved(a);
  expect(b.index).toBe(3);
  expect(b.chapters[b.index].prosePlan).toEqual({
    summary: "沿岸",
    detail: "不改",
    expanded: true,
    planMeta: {
      source: "agent",
      beats: ["上岸", "遇见旅客"],
      characters: ["旅客"],
    },
  });
  await a.press("新建卷");
  await a.type("id:section-summary", "雨夜");
  await a.press("创建卷");
  await a.waitFor("第三卷");
  b = await saved(a);
  expect(b.volumeNames.at(-1)).toBe("第三卷");
  const next = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.rightClick("id:volume-3");
  await next.press("分卷简介");
  expect(next.value("id:section-summary")).toBe("雨夜");
  expect(next.requests().length).toBe(0);
});
test("跨卷拖动按落点排序，拖到分卷首位并展开，按章号、时间和卷号排序保留当前稿", async () => {
  const a = await desk();
  await a.drag("id:chapter-drag-0", "id:chapter-drag-3");
  let b = await saved(a);
  expect(b.chapters.map((c) => c.body)).toEqual([
    "清晨",
    "旧友",
    "灯火",
    "访客",
  ]);
  expect(b.index).toBe(2);
  await a.press("第二卷");
  await a.drag("id:chapter-drag-2", "id:volume-0");
  b = await saved(a);
  expect(b.index).toBe(0);
  expect(a.shows("id:chapter-0")).toBe(true);
  await a.press("排序");
  await a.press("全书章节按章节号排序");
  expect((await saved(a)).chapters.map((c) => c.body)).toEqual([
    "清晨",
    "灯火",
    "访客",
    "旧友",
  ]);
  await a.press("排序");
  await a.press("当前卷按创建时间排序");
  expect((await saved(a)).chapters.map((c) => c.body)).toEqual([
    "灯火",
    "清晨",
    "访客",
    "旧友",
  ]);
  await a.press("排序");
  await a.press("分卷按卷号排序");
  b = await saved(a);
  expect(b.volumeNames).toEqual(["第一卷", "第二卷", "间奏"]);
  expect(b.index).toBe(2);
  expect(b.chapters[b.index].body).toBe("灯火");
  expect(a.value("id:draft")).toBe("灯火");
});
test("目录搜索临时展开折叠卷，右键导出只勾选目标章，导入先预览再追加到卷末", async () => {
  const a = await desk();
  await a.press("第一卷");
  expect(a.shows("id:chapter-2")).toBe(false);
  await a.type("id:bookSearch", "第7章");
  expect(a.shows("id:chapter-2")).toBe(true);
  await a.rightClick("id:chapter-2");
  await a.press("合并导出章节");
  expect(a.accessibility("id:transferChapter-2")?.selected).toBe(true);
  expect(a.accessibility("id:transferChapter-0")?.selected).toBe(false);
  await a.press("取消");
  await a.press("清除搜索");
  expect(a.shows("id:chapter-2")).toBe(false);
  await a.press("导入 / 导出");
  await a.press("导入");
  a.onPick(() => [
    {
      name: "样例.txt",
      data: new TextEncoder().encode("第1章\n保留\n第2章\n不导入"),
    },
  ]);
  await a.press("选择文件");
  await a.waitFor("已选择 · 样例.txt");
  await a.press("解析预览");
  await a.press("id:transferChapter-1");
  expect((await saved(a)).chapters.length).toBe(4);
  await a.press("合到当前卷");
  await a.press("追加到卷末");
  await a.waitFor("导入完成");
  await a.press("打开写作");
  const b = await saved(a);
  expect(b.chapters.length).toBe(5);
  expect(b.chapters[4].body).toBe("保留");
  expect(b.chapters[4].volume).toBe("第一卷");
  expect(a.requests().length).toBe(0);
});
test("正文与目录中文组词尚未提交时拒绝切章、快捷键和关窗，完成后关窗自动提交章名", async () => {
  const a = await desk();
  await a.compose("id:draft", "deng");
  await a.press("新建章节");
  await a.keyboard.press("mod+f");
  expect(a.shows("id:find")).toBe(false);
  expect(a.value("id:chapterTitle")).toBe("第八章 海上");
  expect((await saved(a)).chapters.length).toBe(4);
  await a.compose("id:draft", "");
  await a.press("新建章节");
  await a.waitFor("id:directory-name");
  await a.compose("id:directory-name", "hai");
  await a.window("main").pressClose();
  await a.waitFor("请先完成或取消输入法组词，再关闭");
  await a.compose("id:directory-name", "");
  await a.press("继续编辑");
  if (!a.shows("id:directory-name")) {
    await a.rightClick("id:chapter-2");
    await a.press("重命名");
  }
  await a.clear("id:directory-name");
  await a.type("id:directory-name", "海潮");
  await a.window("main").pressClose();
  expect(a.windowIds().length).toBe(0);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.chapters[b.index].title).toBe("海潮");
  expect(a.storage()["library.v1"]).toBe(a.storage()["library.v1.backup"]);
});
test("待采用的队列计划不能改名、删除、编辑简介或挪动", async () => {
  const data = fixture();
  const c = data.books[0].chapters[0];
  c.body = "";
  c.history = [];
  c.step = { key: "", title: c.title, volume: c.volume };
  const a = await desk(data);
  await a.rightClick("id:chapter-0");
  await a.press("编辑章节");
  await a.clear("id:section-summary");
  await a.type("id:section-summary", "不能改");
  await a.press("保存");
  await a.waitFor("请先完成或跳过相关章节的逐章队列");
  await a.press("取消");
  await a.drag("id:chapter-drag-0", "id:volume-1");
  await a.waitFor("请先完成或跳过逐章队列");
  await a.press("删除选中章节/分卷");
  await a.press("移到回收站");
  await a.waitFor("请先完成或跳过相关章节的逐章队列");
  const b = await saved(a);
  expect(b.chapters[0].prosePlan).toEqual(c.prosePlan);
  expect(b.chapters[0].volume).toBe(c.volume);
});
test("主稿保存失败不能触发目录编辑和切章，未保存正文保留", async () => {
  const raw = JSON.stringify(fixture()),
    main = "qa/inkboat-library.json",
    backup = "qa/inkboat-recovery.json";
  const a = await open("./Conflict.tsx", {
    ...opts,
    storage: {
      [main]: raw,
      [backup]: raw,
      "library.v1": "@file",
      "library.v1.backup": "@file",
      inject: main,
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.type("id:draft", "余烬");
  await a.waitFor("保存失败，请复制备份");
  await a.press("id:chapter-1");
  await a.press("新建章节");
  await a.waitFor("请先重试保存，再操作目录");
  expect(a.value("id:draft")).toBe("灯火余烬");
  expect(a.storage()[main]).toBe(raw);
});
test("选卷后工具栏删除卷、二次确认、撤销恢复完整稿件", async () => {
  const a = await desk();
  await a.press("第一卷");
  await a.press("删除选中章节/分卷");
  await a.waitFor("删除分卷");
  await a.press("移到回收站");
  expect((await saved(a)).chapters.length).toBe(2);
  await a.press("撤销删除");
  expect((await saved(a)).chapters.map((c) => c.body)).toEqual([
    "灯火",
    "清晨",
    "旧友",
    "访客",
  ]);
});
test("提取章纲先打开核对，在作者点击后才请求，采用建议并保存不改正文", async () => {
  const raw = JSON.stringify(fixture());
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "灯火渐远" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fixture");
  await a.press("工具");
  await a.rightClick("id:chapter-0");
  await a.press("提取章纲");
  expect(a.requests().length).toBe(0);
  await a.press("提取章纲");
  await a.waitFor("采用建议");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body?.includes("灯火")).toBe(true);
  expect(a.requests()[0].body?.includes("旧友")).toBe(false);
  expect(a.value("id:section-summary")).toBe("开头");
  await a.press("采用建议");
  expect(a.value("id:section-summary")).toBe("灯火渐远");
  expect((await saved(a)).chapters[0].prosePlan?.summary).toBe("开头");
  await a.press("保存");
  const c = (await saved(a)).chapters[0];
  expect(c.prosePlan?.summary).toBe("灯火渐远");
  expect(c.body).toBe("灯火");
  expect(c.prosePlan?.detail).toBe("不改");
});
test("窄窗口卷章弹窗保持可操作，输入简介时不能直接关闭主窗口", async () => {
  const a = await desk(fixture(), 610);
  await a.press("目录");
  await a.press("新建卷");
  await a.type("id:section-summary", "一段开篇");
  await a.window("main").pressClose();
  expect(a.windowIds().length).toBe(1);
  await a.waitFor("请先保存或取消当前编辑");
  expect(a.shows("id:exitReview")).toBe(true);
  await a.press("继续编辑");
  expect(a.shows("id:exitReview")).toBe(false);
  expect(a.value("id:section-summary")).toBe("一段开篇");
  expect(a.layout("创建卷")?.clipped).toBe(false);
  await a.press("创建卷");
  await a.waitFor("第三卷");
  await a.press("新建章节");
  expect(a.value("id:chapterTitle")).toBe("第1章");
  expect(a.shows("id:directory-name")).toBe(false);
});

async function previewTxt(a: App) {
  await a.press("导入 / 导出");
  await a.press("导入");
  a.onPick(() => [
    {
      name: "归来.txt",
      data: new TextEncoder().encode(
        "第二卷\n第九章\n夜航。\n第三卷 南岸\n第一章\n小船靠岸。\n第二章\n晨曦",
      ),
    },
  ]);
  await a.press("选择文件");
  await a.waitFor("已选择 · 归来.txt");
  await a.press("解析预览");
  await a.waitFor("识别到 3 章，2 卷");
  await a.waitFor("分卷概览");
}
test("原分卷续接同名卷，新卷跟在空卷之后，预览切换不落盘，重开仍在首个导入章", async () => {
  const a = await desk();
  await previewTxt(a);
  await a.press("合到当前卷");
  await a.press("按原卷导入");
  await a.press("id:transferChapter-2");
  expect((await saved(a)).chapters.length).toBe(4);
  await a.press("确认导入");
  await a.waitFor("新增分卷 1 · 新增章节 2");
  await a.waitFor("新增字数 8 · 全书字数 16");
  await a.press("打开写作");
  const b = await saved(a);
  expect(b.volumeNames).toEqual(["第二卷", "第一卷", "间奏", "第三卷 南岸"]);
  expect(b.chapters.map((c) => c.body)).toEqual([
    "灯火",
    "清晨",
    "夜航。",
    "旧友",
    "访客",
    "小船靠岸。",
  ]);
  expect(a.value("id:draft")).toBe("夜航。");
  const reopened = await desk(JSON.parse(a.storage()["library.v1"]));
  expect(reopened.value("id:draft")).toBe("夜航。");
});
test("空白新书导入首卷不残留空章，撤销预览不影响目录", async () => {
  const d = initial();
  d.books[0].name = "起航";
  const a = await desk(d);
  await previewTxt(a);
  await a.press("关闭");
  expect((await saved(a)).chapters.length).toBe(1);
  await previewTxt(a);
  await a.press("确认导入");
  await a.waitFor("新增分卷 1 · 新增章节 3");
  await a.press("打开写作");
  const b = await saved(a);
  expect(b.volumeNames).toEqual(["第二卷", "第三卷 南岸"]);
  expect(b.chapters.map((c) => c.body)).toEqual([
    "夜航。",
    "小船靠岸。",
    "晨曦",
  ]);
});
