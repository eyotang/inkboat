import { test, expect, open } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

const body = "海面上亮起了第一盏灯。";
async function start(width = 1216, height = 780) {
  const data = initial();
  const b = data.books[0];
  b.name = "归港的夜船";
  b.chapters[0].body = body;
  b.chapters[0].bookmark = 3;
  b.chapters.push({ ...chapter(2), body: "远处传来钟声。" });
  const a = await open("../../App.tsx", {
    width,
    height,
    platform: "macos",
    network: {},
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type Desk = Awaited<ReturnType<typeof start>>;
const mode = (a: Desk) => a.window("main").state()?.mode;
async function verify(a: Desk, full: boolean) {
  const label = full ? "退出全屏" : "全屏";
  await a.waitFor("role:button[" + label + "]");
  expect(mode(a)).toBe(full ? "fullScreen" : "normal");
  expect(a.shows("退出专注")).toBe(false);
  for (const name of [
    "id:writingDirectory",
    "id:chapterTitle",
    "id:draft",
    "id:rail-妙笔",
    "id:completionStatus",
    "id:findOpen",
    "id:historyOpen",
    "role:button[" + label + "]",
  ]) {
    expect(a.layout(name)?.clipped).toBe(false);
  }
}
test("桌面全屏保留写作台、章内插入点与撤销，切章不退出全屏", async () => {
  const a = await start();
  await verify(a, false);
  await a.press("回到本章标记");

  await a.press("role:button[全屏]");
  await verify(a, true);
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe("海面上x亮起了第一盏灯。");
  await a.press("撤销");
  expect(a.value("id:draft")).toBe(body);
  await a.press("id:chapter-1");
  await verify(a, true);
  expect(a.value("id:draft")).toBe("远处传来钟声。");
  await a.press("role:button[退出全屏]");
  await verify(a, false);
  expect(a.value("id:draft")).toBe("远处传来钟声。");
  expect(a.requests().length).toBe(0);
});
test("全屏切换与查找、组词独立，取消退出仍然全屏，离开书房还原窗口", async () => {
  const a = await start();
  await a.compose("id:draft", "hai");
  await a.press("role:button[全屏]");
  expect(mode(a)).toBe("normal");
  await a.compose("id:draft", "");
  await a.press("role:button[全屏]");
  await verify(a, true);
  expect(a.shows("id:find")).toBe(false);
  await a.keyboard.press("mod+f");
  await a.waitFor("id:find");
  await a.keyboard.press("escape");
  await verify(a, true);
  await a.press("退出");
  await a.press("继续创作");
  await verify(a, true);
  await a.press("退出");
  await a.press("退出书籍");
  await a.waitFor("id:worksScroll");
  expect(mode(a)).toBe("normal");
  expect(a.shows("role:button[全屏]")).toBe(false);
});

test("窗口请求以系统回报为准，连续点击只发一次，退出还原最大化", async () => {
  const a = await open("./WritingScreenProbe.tsx", { clock: {} });
  await a.press("切换");
  await a.press("切换");
  expect(a.shows("全屏")).toBe(true);
  expect(a.shows("请求/fullScreen")).toBe(true);
  await a.press("系统进入");
  expect(a.shows("退出全屏")).toBe(true);
  await a.press("切换");
  expect(a.shows("请求/fullScreen/maximized")).toBe(true);
  await a.press("系统退出");
  await a.press("系统进入");
  await a.press("离开");
  expect(a.shows("请求/fullScreen/maximized")).toBe(true);
  await a.press("打开");
  await a.press("切换");
  expect(a.shows("请求/fullScreen/maximized/normal")).toBe(true);
});
test("进入动画未完成先离开，迟到的系统事件仍还原原窗口", async () => {
  const a = await open("./WritingScreenProbe.tsx", { clock: {} });
  await a.press("切换");
  await a.press("离开");
  await a.press("系统进入");
  expect(a.shows("请求/fullScreen/maximized")).toBe(true);
  await a.press("系统退出");
  await a.wait(5000);
  expect(a.shows("未能退出全屏，请重试")).toBe(false);
});
test("窗口无回报或拒绝时不假装已切换，超时后能重试", async () => {
  const a = await open("./WritingScreenProbe.tsx", { clock: {} });
  await a.press("切换");
  await a.wait(4200);
  expect(a.shows("当前窗口未能进入全屏")).toBe(true);
  await a.wait(2600);
  expect(a.shows("当前窗口未能进入全屏")).toBe(false);
  await a.press("切换");
  await a.press("系统进入");
  await a.press("拒绝");
  await a.press("切换");
  expect(a.shows("退出全屏")).toBe(true);
  expect(a.shows("未能退出全屏，请重试")).toBe(true);
});
test("窄窗和右侧参考区切换全屏时仍可操作查找与历史", async () => {
  const a = await start(500, 475);
  for (const [w, h] of [
    [500, 475],
    [850, 540],
    [1100, 720],
    [1216, 780],
  ]) {
    await a.setViewport(w, h);
    if (w === 1216) await a.press("素材");
    await a.press("id:toolbar-全屏");
    expect(mode(a)).toBe("fullScreen");
    await a.setViewport(w, h);
    for (const id of ["toolbar-退出全屏", "historyOpen", "findOpen"]) {
      const r = a.layout("id:" + id)!;
      console.log(w, id, r);
      if (id === "toolbar-退出全屏" && w >= 850)
        expect(r.width >= 80 || r.width < 32).toBe(true);
      expect(!r.clipped && r.x >= 0 && r.x + r.width <= w).toBe(true);
    }
    if (w === 1216) expect(a.shows("id:cardScroll")).toBe(true);
    await a.press("id:toolbar-退出全屏");
    expect(mode(a)).toBe("normal");
  }
});

test("工具中的全屏专注与全屏工作区分别退出，已有的全屏模式保持", async () => {
  const a = await start();
  await a.press("工具");
  await a.press("全屏专注");
  await a.waitFor("退出专注");
  expect(mode(a)).toBe("fullScreen");
  expect(a.shows("id:writingDirectory")).toBe(false);
  await a.press("退出专注");
  await verify(a, false);
  await a.press("全屏");
  await a.press("工具");
  await a.press("全屏专注");
  await a.press("退出专注");
  await verify(a, true);
  await a.press("退出全屏");
  await verify(a, false);
});
test("多段正文在全屏时保留光标与格式并能继续写", async () => {
  const a = await start();
  await a.type("id:draft", "\n渡船归来。");
  await a.waitFor("id:formattedDraft");
  await a.type("id:draft", "尾");
  await a.keyboard.press("left");
  await a.press("id:toolbar-全屏");
  await a.keyboard.press("z");
  expect(a.value("id:draft")).toBe(body + "\n渡船归来。z尾");
  await a.press("id:toolbar-退出全屏");
  await a.keyboard.press("k");
  expect(a.value("id:draft")).toBe(body + "\n渡船归来。zk尾");
});
