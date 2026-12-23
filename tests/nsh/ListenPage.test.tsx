import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

function storage() {
  const lib = initial();
  const b = lib.books[0];
  b.chapters[0].body = "星光。海潮！\n  第三句。";
  b.chapters.push({ ...chapter(2), title: "归航", body: "靠岸。" }, chapter(3));
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const opts = {
  width: 1060,
  height: 800,
  platform: "macos" as const,
  clock: {},
};
const start = async (width = 1060) => {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    width,
    height: width === 500 ? 475 : 800,
    storage: storage(),
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.waitFor("从头朗读本章");
  return a;
};
test("听书 · 窄窗逐句定位、专注、目录、空章、去写作", async () => {
  const a = await start(500);
  const position = (id: string) => a.layout("id:" + id)!.y;
  expect(a.shows("id:playerFooter")).toBe(false);
  expect(position("playerTools") < position("playerButtons")).toBe(true);
  await a.setViewport(420, 600);
  await a.wait(50);
  expect(position("playerChapter") < position("playerButtons")).toBe(true);
  expect(position("playerTools") > position("playerButtons")).toBe(true);
  await a.setViewport(500, 475);
  await a.wait(50);
  for (const name of ["下一句", "书架", "从头朗读本章", "朗读设置", "目录"])
    expect(a.layout(name)?.clipped).toBe(false);
  await a.press("下一句");
  await a.waitFor("2 / 4");
  await a.press("下一句");
  await a.waitFor("3 / 4");
  await a.keyboard.press("right");
  await a.waitFor("4 / 4");
  await a.press("专注");
  await a.waitFor("退出专注模式");
  await a.keyboard.press("escape");
  await a.press("目录");
  await a.press("id:listenChapter2");
  await a.waitFor("这一章还没有正文");
  await a.press("上一章");
  await a.waitFor("靠岸。");
  await a.press("去写作");
  expect(a.value("id:draft")).toBe("星光。海潮！\n  第三句。");
  await a.wait(510);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.index).toBe(0);
  expect(JSON.parse(a.storage()["listening.lastBook.v1"]).index).toBe(1);
  expect(b.chapters[0].listen).toBe(9);
  expect(a.requests().length).toBe(0);
});
test("听书 · 跳句和退出取消旧朗读，重开断点与音色", async () => {
  const a = await start();
  await a.press("从头朗读本章");
  await a.waitFor("模拟 · 1 / 停止 · 0 / Tingting/180 第1章");
  await a.press("海潮！");
  await a.waitFor("模拟 · 2 / 停止 · 1 / Tingting/180 海潮！");
  await a.press("朗读设置");
  await a.press("粤语");
  await a.waitFor("模拟 · 3 / 停止 · 2 / Sinji/180 海潮！");
  await a.press("关闭");
  await a.press("书架");
  await a.wait(1100);
  await a.waitFor("模拟 · 3 / 停止 · 3 / Sinji/180 海潮！");
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(3);
  const b = await open("./ListenProbe.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("听书");
  await b.waitFor("3 / 4");
  await b.press("id:playListen");
  await b.waitFor("模拟 · 1 / 停止 · 0 / Sinji/180 海潮！");
  await b.wait(320);
  await b.waitFor("模拟 · 2 / 停止 · 0 / Sinji/180 第三句。");
  await b.press("id:playListen");
  await b.wait(900);
  expect(
    JSON.parse(b.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(9);
});
test("听书 · 本章定时、继续下一章、间隔期间停止", async () => {
  const a = await start();
  await a.press("id:playerTimer");
  await a.press("本章结束后");
  await a.press("第三句。");
  await a.wait(1300);
  await a.waitFor("继续下一章");
  await a.press("继续下一章");
  await a.wait(680);
  await a.waitFor("准备下一章");
  await a.press("id:playListen");
  await a.wait(1300);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].index).toBe(0);
  expect(JSON.parse(a.storage()["listening.lastBook.v1"]).index).toBe(1);
  await a.waitFor("模拟 · 3 / 停止 · 0 / Tingting/180 靠岸。");
});
test("听书 · 失败保存位置，切换到结束章节及重听", async () => {
  const l = initial();
  l.books[0].chapters[0].body = "故障。再试。";
  const raw = JSON.stringify(l);
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("故障。");
  await a.wait(320);
  await a.waitFor("播放出错");
  await a.press("下一句");
  await a.press("再试。");
  await a.wait(320);
  await a.waitFor("重听第一章");
  await a.press("重听第一章");
  await a.waitFor("模拟 · 3 / 停止 · 0 / Tingting/180 第1章");
});

test("听书 · 进度条跳转和自动跨章，空章停止，不留后台语音", async () => {
  const a = await start();
  const track = a.layout("id:listenProgress")!;
  await a.drag("label:章节内朗读进度", { x: track.width / 2 });
  await a.waitFor("3 / 4");
  await a.waitFor("本章 50% · 全书 36%");
  await a.press("朗读设置");
  await a.press("id:readerGap");
  await a.press("立即");
  await a.press("朗读章节标题");
  await a.press("关闭");
  await a.press("第三句。");
  await a.wait(350);
  await a.waitFor("模拟 · 2 / 停止 · 0 / Tingting/180 靠岸。");
  await a.wait(1050);
  await a.waitFor("这一章还没有正文");
  const lib = JSON.parse(a.storage()["library.v1"]);
  expect(lib.books[0].index).toBe(0);
  expect(JSON.parse(a.storage()["listening.lastBook.v1"]).index).toBe(2);
  expect(lib.books[0].chapters[0].listen).toBe(
    lib.books[0].chapters[0].body.length,
  );
  expect(lib.books[0].chapters[1].listen).toBe(3);
  await a.press("书架");
  const b = await open("./ListenProbe.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("听书");
  await b.press("朗读设置");
  await b.waitFor("朗读章节标题");
});

test("听书 · 休眠唤醒到达定时，暂停与位置保留", async () => {
  const a = await start();
  await a.press("id:playerTimer");
  await a.press("15 分钟");
  await a.waitFor("定时剩余 15:00");
  await a.press("海潮！");
  await a.clock!.fastForward(900000);
  await a.waitFor("定时已到，已暂停朗读");
  await a.wait(1500);
  await a.waitFor("3 / 4");
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(3);
});

test("听书 · 长章节连续定位第 81 句，退出时保存定位", async () => {
  const l = initial();
  l.books[0].chapters[0].body = Array.from(
    { length: 160 },
    (_, i) => "句子" + (i + 1) + "。",
  ).join("");
  const raw = JSON.stringify(l);
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.drag("label:章节内朗读进度", {
    x: a.layout("id:listenProgress")!.width / 2,
  });
  await a.waitFor("81 / 161");
  await a.press("下一句");
  await a.waitFor("82 / 161");
  await a.wait(100);
  expect(a.layout("句子81。")?.clipped).toBe(false);
  await a.press("上一句");
  await a.waitFor("81 / 161");
  await a.wait(100);
  expect(a.layout("句子80。")?.clipped).toBe(false);
  await a.press("书架");
  await a.wait(480);
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(l.books[0].chapters[0].body.indexOf("句子80。"));
});
