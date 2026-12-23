import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { sampleLine } from "../../src/core/speech";

function seed(): Record<string, string> {
  const data = initial();
  data.books[0].name = "潮汐档案合成书";
  data.books[0].chapters[0].title = "合成首章";
  data.books[0].chapters[0].body = "应当留在此地的文字。";
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function start(storage = seed(), width = 1512) {
  const a = await open("./ListenProbe.tsx", {
    width,
    height: 875,
    platform: "macos",
    storage,
    clock: {},
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-listening");
  await a.waitFor("id:listen-system");
  return a;
}
type App = Awaited<ReturnType<typeof start>>;
const saved = (a: App) =>
  JSON.parse(a.storage()["listening.controls.v1"] ?? "{}");
const audio = (a: App) =>
  JSON.parse(a.storage()["listening.voices.v1"] ?? "{}");
async function close(a: App) {
  await a.press("id:settings-close");
  await a.waitUntil(() => !a.shows("id:settings-close"));
}
test("听书设置按原版并排引擎和系统音色，试听只读样句，切页停止，立即更新的音色不受外观草稿覆盖", async () => {
  const a = await start();
  const system = a.layout("id:listen-system")!,
    cloud = a.layout("id:listen-cloud")!;
  expect(system.width > 490 && system.width < 510).toBe(true);
  expect(system.y).toBe(cloud.y);
  expect(system.height).toBe(96);
  expect(a.layout("id:listen-voice-Tingting")!.y).toBe(
    a.layout("id:listen-voice-Sinji")!.y,
  );
  await a.press("id:listen-voice-Sinji");
  await a.press("试听");
  await a.waitFor("模拟 · 1 / 停止 · 0 / Sinji/180 " + sampleLine);
  await a.press("停止试听");
  await a.waitFor("试听已停止");
  await a.press("默认音色");
  expect(a.accessibility("id:listen-voice-Tingting")?.selected).toBe(true);
  await a.press("id:listen-voice-Meijia");
  await a.press("试听");
  await a.press("id:settings-appearance");
  await a.wait(800);
  await a.waitFor("模拟 · 2 / 停止 · 2 / Meijia/180 " + sampleLine);
  await a.press("id:settings-theme-green");
  await a.press("id:settings-save");
  await a.waitUntil(() => !a.shows("id:settings-save"));
  const book = JSON.parse(a.storage()["library.v1"]);
  expect(book.preferences.voice).toBe("Meijia");
  expect(book.preferences.paperTone).toBe("green");
  expect(book.books[0].chapters[0].body).toBe("应当留在此地的文字。");
  expect(a.requests().length).toBe(0);
});
test("系统语速与听书页共用 0.5 到 2 倍，音高、音量和章间偏好立即保存，重开仍生效", async () => {
  const a = await start();
  await a.scroll("id:settings-scroll", 460);
  const rate = a.layout("id:speechRate")!;
  await a.drag("label:语速", { x: rate.width });
  await a.waitFor("2.00x");
  await a.drag("label:音量", { x: -rate.width });
  await a.waitFor("0%");
  await a.drag("label:音高", { x: rate.width });
  await a.waitFor("2.00x");
  expect(audio(a).pitch).toBe(2);
  await a.press("恢复默认音高");
  await a.press("自动播放下一章");
  await a.press("朗读章节标题");
  await a.press("缓存云端朗读音频");
  await a.press("label:章节间隔");
  await a.press("2 秒");
  await close(a);
  await a.wait(650);
  expect(saved(a).continuous).toBe(false);
  expect(saved(a).title).toBe(false);
  expect(saved(a).gap).toBe(2000);
  expect(audio(a).pitch).toBe(1);
  expect(audio(a).volume).toBe(0);
  expect(audio(a).cache).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.rate).toBe(360);
  const b = await start(a.storage());
  await b.waitFor("2 秒");
  await b.press("试听");
  await b.waitFor("模拟 · 1 / 停止 · 0 / Tingting/360 " + sampleLine + " 1/0");
  await b.wait(330);
  await b.waitFor("试听完成");
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("默认定时只在进入听书时启用，手选优先，返回保留，冷启恢复，坏值降级关闭", async () => {
  const a = await start();
  await a.scroll("id:settings-scroll", 770);
  await a.press("label:下次进入默认定时");
  await a.press("本章结束后");
  await close(a);
  expect(saved(a).sleepDefault).toBe("本章结束后");
  await a.press("听书");
  await a.waitFor("本章结束后暂停");
  await a.press("id:playerTimer");
  await a.press("15 分钟");
  await a.wait(1200);
  await a.waitFor("定时剩余 14:59");
  await a.press("书架");
  await a.press("继续听");
  await a.waitFor("定时剩余 14:59");
  const b = await start(a.storage());
  await b.waitFor("本章结束后");
  await close(b);
  await b.press("听书");
  await b.waitFor("本章结束后暂停");
  const c = await start({
    ...a.storage(),
    "listening.controls.v1": JSON.stringify({
      sleepDefault: "25 分钟",
      gap: 0,
    }),
  });
  await c.waitFor("立即");
  await c.press("朗读章节标题");
  expect(saved(c).sleepDefault).toBe(undefined);
  await close(c);
  await c.press("听书");
  await c.waitFor("从头朗读本章");
  expect(c.shows("本章结束后暂停")).toBe(false);
  expect(c.texts().some((line) => line.startsWith("定时剩余 "))).toBe(false);
  expect(a.requests().length + b.requests().length + c.requests().length).toBe(
    0,
  );
});
test("窄窗朗读引擎与音色按列排布，诊断不带书名、正文、模型或凭据", async () => {
  const a = await start(seed(), 430);
  expect(a.layout("id:listen-cloud")!.y > a.layout("id:listen-system")!.y).toBe(
    true,
  );
  expect(
    a.layout("id:listen-voice-Tingting")!.y <
      a.layout("id:listen-voice-Sinji")!.y,
  ).toBe(true);
  await a.press("云端朗读");
  await a.press("OpenAI 兼容服务");
  await a.type("id:speechModel", "合成模型");
  await a.press("复制诊断信息");
  expect(a.clipboard()).toBe(
    "朗读引擎 OpenAI 兼容服务\n章节序号 1\n播放状态 未播放\n缓存段数 0",
  );
  await a.press("系统朗读");
  expect(a.requests().length).toBe(0);
});
