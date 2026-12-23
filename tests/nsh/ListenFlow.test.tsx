import { open, test, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";
import { sampleLine, speechProviders } from "../../src/core/speech";
function sample() {
  const lib = initial();
  lib.lastBookId = 2;
  const b = lib.books[0];
  b.name = "雾港来信";
  b.chapters[0].body = "一。二。三。";
  b.chapters.push(
    { ...chapter(2), body: "起风了。" },
    { ...chapter(3), body: "写作章。" },
  );
  b.index = 2;
  lib.books.push({
    ...book(2),
    name: "雾港来信",
    notes: "北岛",
    localBookId: 2,
    chapters: [{ ...chapter(1), body: "另一部。" }],
  });
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const start = async (storage: Record<string, string> = sample()) => {
  const a = await open("./ListenProbe.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    clock: {},
    storage,
    network: {
      ["POST " + speechProviders.openai.url]: {
        headers: { "content-type": "audio/mpeg" },
        body: "ID3local",
      },
    },
  });
  await a.waitFor("已保存");
  return a;
};
test("标题与正文开头共用零偏移，继续听与重新开窗保留各自段落，去写作恢复编辑章", async () => {
  const a = await start();
  await a.press("听书");
  await a.waitFor("1 / 4");
  expect(a.accessibility("id:listenHeading")?.selected).toBe(true);
  await a.press("下一句");
  await a.waitFor("2 / 4");
  expect(a.accessibility("id:listenSentence0")?.selected).toBe(true);
  await a.press("书架");
  await a.waitFor("继续听");
  await a.press("继续听");
  await a.waitFor("2 / 4");
  await a.press("id:playListen");
  await a.waitFor("模拟 · 1 / 停止 · 0 / Tingting/180 一。");
  await a.press("id:playListen");
  await a.press("书架");
  await a.wait(550);
  const b = await start(a.storage());
  await b.press("我的作品");
  await b.press("继续听");
  await b.waitFor("2 / 4");
  await b.press("下一章");
  await b.waitFor("1 / 2");
  await b.press("上一句");
  await b.waitFor("4 / 4");
  await b.press("去写作");
  expect(b.value("id:draft")).toBe("写作章。");
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("两部同名作品轮流听，各自的章和标题断点独立恢复，过期记录不再展示", async () => {
  const a = await start();
  await a.press("听书");
  await a.press("下一章");
  await a.press("下一句");
  await a.press("书架");
  await a.type("id:findBooks", "北岛");
  await a.waitFor("找到 1 部作品");
  await a.press("更多 ···");
  await a.press("text:听书 >> nth=1");
  await a.waitFor("另一部。");
  await a.press("书架");
  await a.wait(500);
  const storage = a.storage();
  const history = JSON.parse(storage["listening.lastBook.v1"]);
  expect(history.book).toBe(2);
  expect(history.prior[0].book).toBe(1);
  expect(history.prior[0].index).toBe(1);
  const b = await start({ ...storage, ...sample() });
  await b.press("听书");
  await b.waitFor("起风了。");
  await b.waitFor("2 / 2");
  await b.press("上一句");
  await b.waitFor("1 / 2");
  await b.press("书架");
  await b.press("继续听");
  await b.waitFor("1 / 2");
  const c = await start({
    ...storage,
    "listening.lastBook.v1": JSON.stringify({ ...history, prior: [], time: 1 }),
  });
  await c.press("我的作品");
  await c.waitFor("id:worksScroll");
  expect(c.shows("继续听")).toBe(false);
});
test("切换朗读标题不跳句，语速下拉与音量快捷键生效，定时跨书架保留", async () => {
  const a = await start();
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("朗读章节标题");
  await a.press("关闭");
  await a.waitFor("1 / 3");
  await a.press("下一句");
  await a.waitFor("2 / 3");
  await a.press("id:playerRate");
  await a.press("1.25x");
  await a.press("id:playerTimer");
  await a.press("本章结束后");
  await a.press("朗读设置");
  await a.press("朗读章节标题");
  await a.press("关闭");
  await a.waitFor("3 / 4");
  await a.keyboard.press("shift+down");
  await a.press("id:playListen");
  await a.waitFor("模拟 · 1 / 停止 · 0 / Tingting/225 二。 1/0.95");
  await a.press("书架");
  await a.press("继续听");
  await a.waitFor("本章结束后暂停");
  await a.waitFor("3 / 4");
  await a.wait(700);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.rate).toBe(225);
  expect(a.requests().length).toBe(0);
});
test("云端同服务多套配置分别保存音色和超时，凭据不跨配置、不入库，必须确认试听", async () => {
  const secret = "offline-only-demo";
  const a = await start();
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("云端朗读");
  await a.press("id:readerService");
  await a.press("OpenAI 兼容服务");
  await a.press("nova");
  await a.press("接口与高级配置");
  await a.press("+");
  await a.press("保存配置");
  await a.type("id:reader-apiKey", secret);
  await a.press("连接测试与试听");
  await a.waitFor(sampleLine);
  expect(a.requests().length).toBe(0);
  await a.press("本次运行记住语音密钥 · 关");
  await a.press("确认发送本次朗读");
  await a.wait(650);
  expect(JSON.parse(a.requests()[0].body!).voice).toBe("nova");
  await a.press("新增一套配置");
  expect(a.value("id:reader-apiKey")).toBe("");
  await a.press("onyx");
  await a.press("保存配置");
  await a.press("连接测试与试听");
  expect(a.value("id:speech-apiKey")).toBe("");
  await a.waitFor("本次运行记住语音密钥 · 关");
  await a.press("取消发送");
  expect(a.requests().length).toBe(1);
  await a.press("id:readerPresets");
  await a.press("OpenAI 兼容服务");
  expect(a.value("id:speechVoice")).toBe("nova");
  await a.press("连接测试与试听");
  await a.waitFor("本次运行记住语音密钥 · 开");
  await a.press("取消发送");
  await a.wait(200);
  expect(JSON.stringify(a.storage()).includes(secret)).toBe(false);
  const prefs = JSON.parse(a.storage()["listening.voices.v1"]);
  expect(prefs.profiles.length).toBe(2);
  expect(prefs.profiles[0].timeoutSeconds).toBe(65);
  const b = await start(a.storage());
  await b.press("听书");
  await b.press("朗读设置");
  await b.press("云端朗读");
  expect(b.value("id:speechVoice")).toBe("onyx");
  expect(b.value("id:reader-apiKey")).toBe("");
  await b.press("id:readerPresets");
  await b.press("OpenAI 兼容服务");
  expect(b.value("id:speechVoice")).toBe("nova");
  expect(b.requests().length).toBe(0);
});
test("本章结束后停止，离开书架重开自动定位下一章，末章播完可重听", async () => {
  const a = await start();
  await a.press("听书");
  await a.press("id:playerTimer");
  await a.press("本章结束后");
  await a.press("三。");
  await a.wait(400);
  await a.waitFor("继续下一章");
  await a.press("书架");
  await a.press("继续听");
  await a.waitFor("起风了。");
  await a.waitFor("1 / 2");
  await a.press("下一章");
  await a.press("写作章。");
  await a.wait(420);
  await a.waitFor("重听第一章");
  await a.waitFor("本章 100% · 全书 100%");
  await a.press("重听第一章");
  await a.waitFor("1 / 4");
  await a.press("书架");
  expect(a.requests().length).toBe(0);
});
test("长章节滚动至末段仍可逐句回跳并暂停，不把视区外句子全部挂载", async () => {
  const raw = sample();
  const lib = JSON.parse(raw["library.v1"]);
  lib.books[0].chapters[0].body = Array.from(
    { length: 801 },
    (_, i) => "小岛" + (i + 1) + "。",
  ).join("\n");
  const data = JSON.stringify(lib);
  const a = await start({ "library.v1": data, "library.v1.backup": data });
  await a.press("听书");
  await a.waitFor("1 / 802");
  const chapterTop = a.layout("id:transcriptHeader")!.y;
  expect(a.shows("小岛801。")).toBe(false);
  await a.scroll("id:listenTranscript", 80000);
  await a.wait(150);
  await a.waitFor("小岛801。");
  await a.press("小岛801。");
  await a.waitFor("802 / 802");
  await a.press("id:playListen");
  await a.press("上一句");
  await a.waitFor("801 / 802");
  await a.wait(90);
  expect(a.layout("id:listenSentence799")?.clipped).toBe(false);
  await a.press("下一章");
  await a.wait(90);
  await a.press("上一句");
  await a.waitFor("802 / 802");
  await a.wait(90);
  expect(a.layout("id:transcriptHeader")?.y).toBe(chapterTop);
  expect(a.shows("小岛801。")).toBe(false);
  await a.press("上一句");
  await a.wait(90);
  expect(a.layout("id:listenSentence799")?.clipped).toBe(false);
});
