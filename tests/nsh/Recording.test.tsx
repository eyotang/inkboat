import { open, test, expect } from "nsh/test";
import { decode, initial, book } from "../../src/core/library";
import { parseMedia } from "../../src/core/sparkMedia";
import { micLimit } from "../../src/core/sparkRecording";
import { wave } from "../../src/core/wave";
import { createSession } from "../../src/state/session";
import { createSparks } from "../../src/state/sparks";
import type { Desktop } from "../../src/persistence/ports";

async function page(scenario = "", saved?: Record<string, string>) {
  const raw = JSON.stringify(initial());
  const app = await open("./RecordingHarness.tsx", {
    width: 430, height: 860, platform: "macos", network: {}, clock: {},
    storage: saved ?? { scenario, "library.v1": raw, "library.v1.backup": raw },
  });
  await app.waitFor("已保存");
  await app.press("id:quick-灵感速记");
  await app.waitFor("id:sparkMic");
  return app;
}

test("窄窗点击后采集，波形跟随音量；停止、试听、重录取消、显式保存、冷启再播放", async () => {
  const a = await page();
  await a.type("id:spark", "海潮");
  expect(a.storage().trace).toBe(undefined);
  await a.press("role:button[麦克风录音]");
  await a.waitFor("停止录音");
  const height = () => a.layout("id:sparkBar-31")!.height;
  const heights = [height()];
  for (const ms of [220, 220, 250, 620]) {
    await a.wait(ms);
    heights.push(height());
  }
  console.log("bar heights", heights);
  expect(heights[0]).toBe(2);
  expect(heights[1] > heights[0] && heights[2] > heights[1]).toBe(true);
  expect(heights[3] < heights[2] && heights[3] > heights[4]).toBe(true);
  expect(heights[4]).toBe(2);
  expect(a.shows("正在录音 00:01 / 02:11")).toBe(true);
  for (const id of ["sparkStop", "sparkCancel", "sparkWave"]) {
    const box = a.layout("id:" + id)!;
    expect(box.x >= 0 && box.x + box.width <= 430).toBe(true);
  }
  await a.press("停止录音");
  await a.waitFor("试听");
  expect(a.storage().trace).toBe("begin1 stop1 release1 ");
  await a.press("试听");
  await a.wait(80);
  const hash = a.storage().played;
  expect(hash.length).toBe(64);
  await a.press("重录");
  await a.press("取消录音");
  expect(a.storage().trace).toBe("begin1 stop1 release1 begin2 release2 ");
  await a.press("试听");
  expect(a.storage().played).toBe(hash);
  expect(a.value("id:spark")).toBe("海潮");
  expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(0);
  expect(a.storage()["spark." + hash]).toBe(undefined);
  await a.press("保存灵感");
  await a.waitFor("播放语音");
  await a.wait(620);
  const saved = a.storage();
  const l = decode(saved["library.v1"]);
  expect(l.books[0].cards.length).toBe(1);
  expect(l.books[0].cards[0].content).toBe("海潮");
  expect(l.books[0].cards[0].sparkMedia).toEqual({ type: "语音", id: hash });
  expect(l.inspirations.length).toBe(0);
  const wav = parseMedia(saved["spark." + hash]).bytes;
  expect(new DataView(wav.buffer).getUint32(24, true)).toBe(16000);
  console.log("saved WAV", wav.length, hash);
  const b = await page("", { ...saved, played: "", trace: "" });
  await b.press("播放语音");
  await b.wait(100);
  expect(b.storage().played).toBe(hash);
  expect(b.storage().trace).toBe("");
  expect(a.requests().length + b.requests().length).toBe(0);
});

test("拒权、无设备和中断都释放会话，原文不变且不保存", async () => {
  for (const [scenario, reason] of [["denied", "权限被拒绝"], ["missing", "无法打开"], ["lost", "录音中断"]]) {
    const a = await page(scenario);
    await a.type("id:spark", "原文");
    await a.press("id:sparkMic");
    await a.wait(360);
    expect(a.texts().some(t => t.includes(reason))).toBe(true);
    expect(a.storage().trace).toBe("begin1 release1 ");
    expect(a.value("id:spark")).toBe("原文");
    expect(a.shows("试听")).toBe(false);
    expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(0);
  }
});

test("已关闭时保留启动首错，释放未确认时禁止重开", () => {
  for (const [first, receipt, tip] of [
    [2, 6, "权限被拒绝"], [3, 6, "无法打开麦克风"], [4, 6, "录音中断"],
    [6, 6, "停止异常"], [3, 5, "释放未确认"],
  ] as const) {
    let opens = 0;
    const ports: Pick<Desktop, "microphone"> = { microphone: {
      begin() { return ++opens; },
      read() { return new Uint8Array([first]); },
      stop() {},
      cancel() { return receipt; },
    } };
    const disk = ports as Desktop;
    const session = createSession(disk);
    session.data.set(initial());
    session.ready.set(true);
    const s = createSparks(session, disk, async () => { throw Error(); }, () => "");
    const mic = s.media.recording;
    s.draft.set("原文");
    mic.begin();
    expect(s.message().includes(tip)).toBe(true);
    expect(mic.phase()).toBe(receipt === 5 ? "failed" : "idle");
    mic.begin();
    expect(opens).toBe(receipt === 5 ? 1 : 2);
    expect(s.draft()).toBe("原文");
    expect(s.media.pending()).toBe(undefined);
  }
});

test("等待授权可取消，离页和关窗都释放，已有导入附件不会被录音替换", async () => {
  const a = await page("waiting");
  await a.type("id:spark", "保留文本");
  await a.press("id:sparkMic");
  await a.press("取消录音");
  await a.press("id:sparkMic");
  await a.press("返回首页");
  await a.wait(120);
  expect(a.storage().trace).toBe("begin1 release1 begin2 release2 ");
  await a.press("灵感素材");
  expect(a.value("id:spark")).toBe("保留文本");
  a.onPick(() => [{ name: "tone.wav", data: wave(.1, () => 0) }]);
  await a.press("添加语音");
  await a.waitFor("试听");
  expect(a.enabled("id:sparkMic")).toBe(false);
  expect(a.storage().trace).toBe("begin1 release1 begin2 release2 ");
  await a.press("移除附件");
  await a.press("id:sparkMic");
  await a.window("main").pressClose();
  await a.wait(600);
  expect(a.storage().trace).toBe("begin1 release1 begin2 release2 begin3 release3 ");
  expect(a.windowIds()).toEqual(["main"]);
  expect(a.value("id:spark")).toBe("保留文本");
  await a.press("放弃草稿并关闭");
  await a.wait(150);
  expect(a.windowIds().length).toBe(0);
  expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(0);
});

test("同名作品切换和迟到的结束帧不能串书，也不会自动保存、清除旧附件或标签", async () => {
  const data = initial();
  data.books.push({ ...book(2), localBookId: 2, name: data.books[0].name });
  const released: number[] = [];
  let id = 0, stop = false;
  const ports: Pick<Desktop, "microphone"> = {
    microphone: {
      begin() { stop = false; return ++id; },
      read() {
        if (stop && id === 2) change(1);
        return new Uint8Array([stop ? 1 : 0, id, 0]);
      },
      stop() { stop = true; },
      cancel(token: number) { released.push(token); return 1; },
    },
  };
  const disk = ports as Desktop;
  const session = createSession(disk);
  session.data.set(data);
  session.ready.set(true);
  const change = (index: number) => session.data.set({ ...data, index });
  const app = createSparks(session, disk, async () => { throw Error(); }, () => "");
  const m = app.media, mic = m.recording;
  app.draft.set("甲");
  m.draftTag.set("标签");
  mic.begin();
  await app.save();
  mic.stop();
  const old = m.pending();
  expect(old?.bytes[44]).toBe(1);
  mic.begin();
  mic.begin();
  mic.stop();
  expect(released).toEqual([1, 2]);
  expect(m.pending()).toBe(undefined);
  expect(app.draft()).toBe("");
  app.draft.set("乙");
  mic.begin();
  change(0);
  expect(released).toEqual([1, 2, 3]);
  expect(app.draft()).toBe("甲");
  expect(m.draftTag()).toBe("标签");
  expect(m.pending()).toBe(old);
  mic.begin();
  mic.stop();
  expect(m.pending()?.bytes[44]).toBe(4);
  m.removeAttachment();
  expect(m.pending()).toBe(undefined);
  expect(app.draft()).toBe("甲");
  change(1);
  expect(app.draft()).toBe("乙");
  expect(data.books.map(b => b.cards.length)).toEqual([0, 0]);
});

test("Tab 到麦克风按钮，回车开始，保存及附件按钮在录音期间不可用", async () => {
  const a = await page();
  await a.type("id:spark", "键盘原文");
  for (let n = 0; n < 3; n++) await a.keyboard.press("tab");
  await a.keyboard.press("enter");
  expect(a.shows("role:button[停止录音]")).toBe(true);
  expect(a.shows("role:button[取消录音]")).toBe(true);
  expect(a.enabled("保存灵感")).toBe(false);
  expect(a.enabled("添加语音")).toBe(false);
  expect(a.enabled("添加图片")).toBe(false);
  await a.press("取消录音");
  expect(a.value("id:spark")).toBe("键盘原文");
  expect(a.storage().trace).toBe("begin1 release1 ");
});

test("上限只生成草稿，重录中断、异常帧或保存失败都保留上次录音", async () => {
  let id = 0, releases = 0, writes = 0;
  const ports: Partial<Desktop> = {
    microphone: {
      begin() { return ++id; },
      read(token) {
        if (token === 1) {
          const packet = new Uint8Array(micLimit + 1);
          packet[0] = 1;
          return packet;
        }
        if (token === 2) return new Uint8Array([4]);
        if (token === 3) return new Uint8Array([0, 10]);
        throw Error("native read");
      },
      stop() { throw Error("unexpected stop"); },
      cancel() { releases++; return 1; },
    },
    dataDir: "/fixture",
    fingerprintBytes: () => "0".repeat(64),
    atomic: async () => { writes++; throw Error("disk full"); },
  };
  const disk = ports as Desktop;
  const session = createSession(disk);
  session.ready.set(true);
  const app = createSparks(session, disk, async () => { throw Error(); }, () => "");
  app.draft.set("原文");
  const m = app.media;
  m.recording.begin();
  const file = m.pending();
  expect(file?.bytes.length).toBe(4 * 1024 * 1024);
  expect(app.message().includes("4 MiB")).toBe(true);
  for (let i = 0; i < 3; i++) {
    m.recording.begin();
    expect(m.pending()).toBe(file);
    expect(m.working()).toBe(false);
  }
  expect(releases).toBe(4);
  expect(writes).toBe(0);
  await app.save();
  expect(writes).toBe(1);
  expect(app.message().includes("草稿已保留")).toBe(true);
  expect(m.pending()).toBe(file);
  expect(app.draft()).toBe("原文");
  expect(session.b().cards.length).toBe(0);
});

for (const quit of [false, true]) {
  test("停止后 90 ms 请求退出，等待回填并检查最新草稿 " + quit, async () => {
    const a = await page("delayed");
    if (quit) {
      await a.type("id:spark", "原文");
      await a.press("麦克风录音");
      await a.press("停止录音");
      await a.wait(400);
      await a.press("试听");
      await a.wait(80);
    }
    const old = a.storage().played;
    await a.press("id:sparkMic");
    await a.wait(290);
    await a.press("停止录音");
    await a.wait(90);
    expect(a.shows("正在处理录音，请稍候…")).toBe(true);
    expect(a.shows("取消录音")).toBe(false);
    expect(a.enabled("保存灵感")).toBe(false);
    if (quit) await a.type("id:spark", "续写");
    const latest = a.value("id:spark");
    expect(latest).toBe(quit ? "原文续写" : "");
    const request = () => quit ? a.quitRequest() : a.window("main").pressClose();
    await request();
    await request();
    await a.wait(500);
    console.log("post-release", quit, latest, a.storage().trace, a.windowIds());
    expect(a.windowIds()).toEqual(["main"]);
    expect(a.quit()).toBe(false);
    expect(a.shows("放弃草稿并关闭")).toBe(true);
    expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(0);
    await a.press("继续编辑");
    expect(a.value("id:spark")).toBe(latest);
    await a.press("试听");
    await a.wait(100);
    const id = a.storage().played;
    expect(id.length === 64 && id !== old).toBe(true);
    await a.press("保存灵感");
    await a.wait(700);
    const saved = a.storage();
    const cards = decode(saved["library.v1"]).books[0].cards;
    expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
    expect(cards.length).toBe(1);
    expect(cards[0].sparkMedia?.id).toBe(id);
    expect(cards[0].content).toBe(latest || "语音灵感");
    const b = await page("", { ...saved, played: "" });
    await b.press("播放语音");
    await b.wait(100);
    expect(b.storage().played).toBe(id);
    expect(b.requests().length + a.requests().length).toBe(0);
    console.log("cold", id, parseMedia(saved["spark." + id]).bytes.length, cards[0].content);
  });
}

test("取消后等待释放再重录，退出需明确放弃且不写入", async () => {
  const a = await page("delayed");
  await a.press("麦克风录音");
  await a.press("取消录音");
  await a.wait(90);
  expect(a.shows("正在释放麦克风，请稍候…")).toBe(true);
  expect(a.shows("id:sparkMic")).toBe(false);
  expect(a.storage().trace).toBe("begin1 ");
  await a.wait(300);
  await a.press("麦克风录音");
  await a.press("停止录音");
  await a.wait(90);
  await a.window("main").pressClose();
  await a.wait(450);
  expect(a.storage().trace).toBe("begin1 release1 begin2 stop2 release2 ");
  await a.press("放弃草稿并关闭");
  await a.wait(120);
  expect(a.windowIds().length).toBe(0);
  const saved = a.storage();
  expect(decode(saved["library.v1"]).books[0].cards.length).toBe(0);
  expect(Object.keys(saved).filter(k => k.startsWith("spark."))).toEqual([]);
});

test("释放拒绝后禁止重开，保留旧稿试听与退出警告", async () => {
  const a = await page("refuse");
  await a.type("id:spark", "原文");
  await a.press("麦克风录音");
  await a.press("停止录音");
  await a.press("试听");
  await a.wait(80);
  const id = a.storage().played;
  await a.press("重录");
  await a.press("停止录音");
  await a.wait(90);
  expect(a.texts().some(t => t.includes("释放未确认"))).toBe(true);
  expect(a.shows("id:sparkMic")).toBe(false);
  expect(a.storage().trace).toBe("begin1 stop1 release1 begin2 stop2 ");
  await a.quitRequest();
  await a.wait(100);
  expect(a.quit()).toBe(false);
  await a.press("继续编辑");
  expect(a.value("id:spark")).toBe("原文");
  await a.press("试听");
  await a.wait(80);
  expect(a.storage().played).toBe(id);
  await a.press("保存灵感");
  await a.wait(700);
  expect(decode(a.storage()["library.v1"]).books[0].cards[0].sparkMedia?.id).toBe(id);
  expect(a.shows("id:sparkMic")).toBe(false);
});

for (const abandon of [false, true]) {
  test("超时保留在途录音，复查或手动放弃 " + abandon, async () => {
    const a = await page("late");
    await a.type("id:spark", "保留");
    await a.press("麦克风录音");
    await a.press("停止录音");
    await a.wait(90);
    await a.window("main").pressClose();
    await a.wait(3750);
    expect(a.windowIds()).toEqual(["main"]);
    expect(a.texts().some(t => t.includes("释放超时"))).toBe(true);
    await a.press("继续编辑");
    expect(a.shows("id:sparkMic")).toBe(false);
    expect(a.enabled("保存灵感")).toBe(false);
    await a.press(abandon ? "放弃本次录音" : "重新检查释放状态");
    await a.wait(700);
    expect(a.shows("试听")).toBe(!abandon);
    expect(a.storage().trace).toBe("begin1 stop1 release1 ");
    expect(a.value("id:spark")).toBe("保留");
    expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(0);
  });
}

test("终帧等候中切书，旧录音只进原作品草稿，不覆盖乙书", async () => {
  const data = initial();
  data.books.push({ ...book(2), localBookId: 2, name: data.books[0].name });
  let id = 0, stop = false, ready = false;
  const ports: Pick<Desktop, "microphone"> = { microphone: {
    begin() { stop = false; return ++id; },
    read() { return stop ? new Uint8Array([+ready]) : new Uint8Array([0, id, 0]); },
    stop() { stop = true; },
    cancel() { return 1; },
  } };
  const disk = ports as Desktop;
  const session = createSession(disk);
  session.data.set(data);
  session.ready.set(true);
  const s = createSparks(session, disk, async () => { throw Error(); }, () => "");
  const m = s.media, mic = m.recording;
  const change = (index: number) => session.data.set({ ...data, index });
  mic.begin();
  mic.stop();
  expect(mic.leave()).toBe(false);
  change(1);
  s.draft.set("乙");
  m.draftTag.set("乙签");
  mic.begin();
  expect(id).toBe(1);
  const held = mic.prepareExit();
  ready = true;
  await held;
  expect(m.pending()).toBe(undefined);
  expect(s.exitDraft().more).toBe(true);
  mic.begin();
  mic.stop();
  expect(m.pending()?.bytes[44]).toBe(2);
  change(0);
  expect(s.draft()).toBe("");
  expect(m.pending()?.bytes[44]).toBe(1);
  change(1);
  expect(s.draft()).toBe("乙");
  expect(m.draftTag()).toBe("乙签");
  expect(m.pending()?.bytes[44]).toBe(2);
  expect(data.books.map(b => b.cards.length)).toEqual([0, 0]);
});

for (const mode of ["ordered", "permuted"]) {
  test("逐帧检查 34 个合成输入包与末柱高度 " + mode, async () => {
    const a = await page(mode);
    const expected = mode === "ordered"
      ? [2,2,2,2,2,8,8,8,8,8,25,25,25,25,25,25,18,13,10,8,6,5,4,3,3,3,2,2,2,2,2,2,2,2]
      : [2,25,18,13,10,8,25,18,13,25,18,13,10,8,25,18,13,10,8,8,6,5,25,18,13,10,8,25,18,13,10,8,8,6];
    await a.press("麦克风录音");
    for (let i = 0; i < expected.length; i++) {
      if (i) await a.wait(40);
      const height = a.layout("id:sparkBar-31")!.height;
      const frame = a.storage().frame;
      console.log("FRAME", mode, i * 40, frame, height, expected[i]);
      expect(Number(frame.split("/")[0])).toBe(i + 1);
      expect(height).toBe(expected[i]);
    }
    await a.press("停止录音");
    await a.press("试听");
    await a.wait(80);
    const id = a.storage().played;
    await a.press("保存灵感");
    await a.wait(700);
    const saved = a.storage();
    expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
    expect(parseMedia(saved["spark." + id]).bytes.length).toBe(43564);
    const b = await page("", { ...saved, played: "" });
    await b.press("播放语音");
    await b.wait(100);
    expect(b.storage().played).toBe(id);
    console.log("FRAME-COLD", mode, id);
  });
}
