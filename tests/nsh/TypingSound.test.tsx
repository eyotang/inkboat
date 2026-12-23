import { open, test, expect } from "nsh/test";
import { createSound } from "../../src/platform/sound";
import { typingSounds } from "../../src/core/typingSound";

test("音效切换停止旧采样，狗狗汪叫不重叠，单发枪声间隔 50 毫秒", async () => {
  let now = 0;
  const events: string[] = [];
  const player = createSound(
    async (source) => {
      const key =
        typeof source === "string" ? source.split("/").pop() : "synth";
      return {
        play() {
          events.push(key + " play");
        },
        stop() {
          events.push(key + " stop");
        },
        dispose() {
          events.push(key + " dispose");
        },
      };
    },
    () => now,
  );
  await player.set(5);
  player.play();
  now = 499;
  player.play();
  now = 500;
  player.play();
  await player.set(4);
  player.play();
  now = 549;
  player.play();
  now = 550;
  player.play();
  await player.set(0);
  player.play();
  expect(events.join(",")).toBe(
    "dog.wav play,dog.wav play,dog.wav stop,dog.wav dispose,gunshot.wav play,gunshot.wav play,gunshot.wav stop,gunshot.wav dispose",
  );
});

test("设置六档依序持久化，重开后连续输入复用同一声音，粘贴静音", async () => {
  const opts = { width: 1280, height: 920, platform: "macos" as const };
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("设置");
  await app.press("写作体验");
  await app.waitFor("打字提示音");
  expect(app.accessibility("role:button[老式打字机]")?.selected).toBe(true);
  expect(
    app
      .audio()
      .map((e) => e.command)
      .join(","),
  ).toBe("load");
  for (const { label, tone } of typingSounds) {
    const before = app.audio().length;
    await app.press(label);
    expect(app.audio().length).toBe(before);
    expect(app.accessibility("role:button[" + label + "]")?.selected).toBe(
      true,
    );
    await app.press("id:settings-save");
    await app.waitUntil(() => !app.shows("id:settings-save"));
    expect(JSON.parse(app.storage()["library.v1"]).preferences.tone).toBe(tone);
    await app.press("设置");
    await app.press("写作体验");
    expect(app.shows("无法加载音效")).toBe(false);
  }
  expect(app.accessibility("role:button[静音]")?.selected).toBe(true);
  await app.press("狗狗汪叫");
  await app.press("id:settings-save");
  await app.waitUntil(() => !app.shows("id:settings-save"));
  expect(app.audio().filter((e) => e.command === "play").length).toBe(0);
  expect(app.audio().filter((e) => e.command === "load").length).toBe(7);
  expect(app.audio().filter((e) => e.command === "unload").length).toBe(6);
  expect(app.requests().length).toBe(0);
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.paste("id:draft", { text: "写在前面" });
  expect(next.audio().filter((e) => e.command === "play").length).toBe(0);
  await next.type("id:draft", "风");
  await next.wait(560);
  await next.type("id:draft", "雷");
  await next.wait(560);
  await next.type("id:draft", "雨");
  expect(
    next
      .audio()
      .map((e) => e.command)
      .join(","),
  ).toBe("load,play,play,play");
  expect(next.audio().every((e) => e.src.endsWith("/dog.wav"))).toBe(true);
  await next.press("偏好");
  await next.press("静音");
  await next.press("完成");
  await next.type("id:draft", "停");
  expect(
    next
      .audio()
      .map((e) => e.command)
      .join(","),
  ).toBe("load,play,play,play,stop,unload");
  expect(next.requests().length).toBe(0);
});

test("迟到的加载不能替换新声音，静音后释放尚在加载的采样", async () => {
  const events: string[] = [];
  const sample = (name: string) => ({
    play() {
      events.push(name + " play");
    },
    stop() {
      events.push(name + " stop");
    },
    dispose() {
      events.push(name + " dispose");
    },
  });
  let resolve!: (clip: ReturnType<typeof sample>) => void;
  const player = createSound((source) =>
    typeof source === "string"
      ? new Promise((r) => (resolve = r))
      : Promise.resolve(sample("new")),
  );
  const first = player.set(5);
  player.play();
  await player.set(1);
  resolve(sample("late"));
  await first;
  player.play();
  const second = player.set(4);
  await player.set(0);
  resolve(sample("muted"));
  await second;
  player.play();
  expect(events.join(",")).toBe(
    "late dispose,new play,new stop,new dispose,muted dispose",
  );
});

test("两种机械轴每次按键独立在 ±8% 范围内改变音高，老式打字机固定", async () => {
  const rates: number[] = [];
  let value = 0;
  const player = createSound(
    async () => ({
      play(options) {
        rates.push(options?.rate ?? 1);
      },
      stop() {},
      dispose() {},
    }),
    () => 0,
    () => value,
  );
  for (const tone of [2, 3, 1]) {
    await player.set(tone);
    value = 0;
    player.play();
    value = 1;
    player.play();
  }
  expect(rates.join(",")).toBe("0.92,1.08,0.92,1.08,1,1");
});
