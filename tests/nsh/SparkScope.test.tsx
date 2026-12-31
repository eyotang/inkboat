import { open, test, expect } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const png = new Uint8Array([...atob(pixel)].map((c) => c.charCodeAt(0)));

function library() {
  const l = initial();
  l.books[0].name = "甲书";
  l.books.push({ ...book(2), name: "乙书", localBookId: 2 });
  return l;
}
async function load(l = library(), storage: Record<string, string> = {}) {
  const raw = JSON.stringify(l);
  const a = await open("../../App.tsx", {
    platform: "linux",
    width: 1280,
    height: 860,
    storage: { ...storage, "library.v1": raw, "library.v1.backup": raw },
    network: {},
  });
  await a.waitFor("已保存");
  return a;
}
test("甲书只看本书带图草稿离开重入，落盘后乙书冷启隔离", async () => {
  const a = await load();
  await a.press("灵感素材");
  await a.press("只看本书");
  await a.type("id:spark", "海风照片");
  a.onPick(() => [{ name: "x.png", data: png }]);
  await a.press("添加图片");
  await a.waitFor("移除附件");
  await a.press("返回首页");
  await a.press("灵感素材");
  await a.waitFor("查看全库灵感");
  expect(a.value("id:spark")).toBe("海风照片");
  await a.waitFor("移除附件");
  await a.press("保存灵感");
  await a.waitFor("查看图片");
  await a.wait(530);
  const disk = a.storage(),
    l = decode(disk["library.v1"]);
  console.log(
    "private images",
    l.books[0].cards.length,
    "library images",
    l.inspirations.length,
  );
  expect(l.inspirations.length).toBe(0);
  expect(l.books[0].cards.length).toBe(1);
  l.index = 1;
  const b = await load(l, disk);
  await b.press("灵感素材");
  await b.waitFor("灵感列表");
  expect(b.shows("海风照片")).toBe(false);
  expect(b.shows("查看图片")).toBe(false);

  l.index = 0;
  const c = await load(l, disk);
  await c.press("灵感素材");
  await c.press("查看图片");
  await c.waitFor("收起图片");
  expect(a.requests().length + b.requests().length + c.requests().length).toBe(
    0,
  );
  console.log("B read image", false, "A reopened image true");
});
test("首页加号速记失焦后乙书冷启隔离", async () => {
  const a = await load();
  await a.press("id:addNote");
  await a.type("id:homeNote", "甲书速记");
  await a.keyboard.press("tab");
  await a.wait(560);
  const l = decode(a.storage()["library.v1"]);
  console.log(
    "private quicknotes",
    l.books[0].cards.length,
    "library quicknotes",
    l.inspirations.length,
  );
  expect(l.inspirations.length).toBe(0);
  l.index = 1;
  const b = await load(l);
  await b.press("灵感素材");
  await b.waitFor("灵感列表");
  expect(b.shows("甲书速记")).toBe(false);
});
test("切换列表范围不改变保存归属，共享只有经确认才复制一条，编辑不会修改已共享的副本", async () => {
  const a = await load();
  await a.press("灵感素材");
  await a.press("只看本书");
  await a.type("id:spark", "只在本书");
  await a.press("查看全库灵感");
  await a.press("保存灵感");
  await a.waitFor("只在本书");
  await a.type("id:spark", "外发图片");
  a.onPick(() => [{ name: "fixture.png", data: png }]);
  await a.press("添加图片");
  await a.waitFor("移除附件");
  await a.press("保存灵感");
  await a.waitFor("查看图片");
  await a.press("id:sparkShare-0");
  await a.waitFor("确认共享到全库");
  await a.press("只看本书");
  expect(a.shows("确认共享到全库")).toBe(false);
  await a.press("id:sparkShare-0");
  await a.press("返回首页");
  await a.press("灵感素材");
  expect(a.shows("确认共享到全库")).toBe(false);
  await a.wait(440);
  expect(decode(a.storage()["library.v1"]).inspirations.length).toBe(0);
  await a.press("id:sparkShare-0");
  await a.press("确认共享到全库");
  await a.waitFor("已共享一份到全库，本书原件保留");
  await a.waitFor("查看全库灵感");
  await a.press("外发图片");
  await a.type("id:inspirationEdit", "新稿");
  await a.press("完成编辑");
  await a.wait(600);
  const disk = a.storage(),
    l = decode(disk["library.v1"]);
  expect(l.books[0].cards[1].content).toBe("外发图片新稿");
  expect(l.inspirations.length).toBe(1);
  expect(l.inspirations[0].content).toBe("外发图片");
  expect(l.inspirations[0].sparkShared).toBe(true);
  expect(l.books[0].cards[1].sparkShared).toBe(undefined);
  l.index = 1;
  const b = await load(l, disk);
  await b.press("灵感素材");
  await b.press("查看图片");
  await b.waitFor("收起图片");
  expect(b.shows("只在本书")).toBe(false);
  expect(b.shows("外发图片新稿")).toBe(false);
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("首页仅编辑本书，选择共享时核对原文，取消或改写后原确认无效", async () => {
  const l = library();
  l.inspirations.push({
    kind: "灵感",
    content: "已共享的旧文",
    title: "旧文",
    removed: false,
  });
  const a = await load(l);
  expect(a.value("id:homeNote")).toBe("");
  await a.waitFor("仅本书 · 《甲书》");
  await a.type("id:homeNote", "本书记录");
  await a.keyboard.press("tab");
  await a.press("id:homeShareNote");
  await a.waitFor("确认共享到全库");
  await a.type("id:homeNote", "更新");
  await a.keyboard.press("tab");
  expect(a.shows("确认共享到全库")).toBe(false);
  await a.press("id:homeShareNote");
  await a.press("取消分享");
  await a.wait(520);
  expect(decode(a.storage()["library.v1"]).inspirations.length).toBe(1);
  await a.press("id:homeShareNote");
  await a.press("确认共享到全库");
  await a.wait(540);
  const reopened = decode(a.storage()["library.v1"]);
  expect(reopened.inspirations.map((c) => c.content)).toEqual([
    "已共享的旧文",
    "本书记录更新",
  ]);
  expect(reopened.books[0].cards.length).toBe(1);
});

import { createSession } from "../../src/state/session";
import { createSparks } from "../../src/state/sparks";
import { newInspiration } from "../../src/core/inspiration";
import { notePacket, mediaURL } from "../../src/core/sparkMedia";
import { dropTip } from "../../src/core/sparkDrop";
import { checkAudio, audioUnknown } from "../../src/core/sparkAudio";
import { monoPcm, wave } from "../../src/core/wave";
import type { Desktop } from "../../src/persistence/ports";

function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}
function setup(options: Partial<Desktop> = {}) {
  const id = "0".repeat(64);
  const disk = {
    dataDir: "/demo",
    readBytes: async () => png,
    fingerprintBytes: () => id,
    droppedSize: async () => png.length,
    ...options,
  } as Desktop;
  const session = createSession(disk);
  session.data.set(library());
  session.ready.set(true);
  const app = createSparks(
    session,
    disk,
    async () => {
      throw Error();
    },
    () => "",
  );
  const change = (index: number) =>
    session.data.set({ ...session.data(), index });
  return { session, app, media: app.media, change, id };
}
test("切书恢复各自草稿与图片，离开、切书再返回均拒绝迟到选择器", async () => {
  const picker = pending<Awaited<ReturnType<Desktop["pick"]>>>();
  const { app, change, media } = setup({ pick: () => picker.promise });
  app.draft.set("甲草稿");
  await media.drop({ uris: ["file:///tmp/甲.png"], links: [] }, app.draft);
  expect(media.pending()?.type).toBe("图片");
  const old = media.pick("语音", app.draft);
  change(1);
  expect(app.draft()).toBe("");
  expect(media.pending()).toBe(undefined);
  app.draft.set("乙草稿");
  change(0);
  picker.resolve({
    name: "tone.wav",
    file: { size: 90, arrayBuffer: async () => wave(0.1, () => 0).buffer },
  } as never);
  await old;
  expect(app.draft()).toBe("甲草稿");
  expect(media.pending()?.type).toBe("图片");
  expect(media.working()).toBe(false);
  change(1);
  expect(app.draft()).toBe("乙草稿");
  const late = media.pick("语音", app.draft);
  media.invalidate();
  await late;
  expect(media.pending()).toBe(undefined);
  expect(media.working()).toBe(false);
});
test("切书、原地修改、离开、读附件期间取消与重放确认均不能扩大可见范围", async () => {
  const reader = pending<Uint8Array>();
  const { media, session, change, id } = setup({
    readBytes: () => reader.promise,
  });
  const owner = session.b();
  const row = newInspiration("秘密");
  owner.cards.push(row);
  const stale = media.review(row);
  change(1);
  change(0);
  expect(await stale.confirm("library")).toBe(false);
  const old = media.review(row);
  row.content = "另一版";
  expect(await old.confirm("library")).toBe(false);
  const left = media.review(row);
  media.invalidate();
  expect(await left.confirm("file")).toBe(false);
  row.sparkMedia = { type: "图片", id };
  const cancel = media.review(row);
  const delayed = cancel.confirm("library");
  cancel.cancel();
  reader.resolve(png);
  expect(await delayed).toBe(false);
  expect(session.data().inspirations.length).toBe(0);
  const fresh = media.review(row);
  expect(fresh.valid()).toBe(true);
  fresh.cancel();
  expect(await fresh.confirm("library")).toBe(false);
});
test("文件拖入共用附件校验，失败保留原草稿，取消未完成的文件读取", async () => {
  const audio = wave(0.1, () => 0.02);
  const files: Record<string, Uint8Array> = {
    "/tmp/图.png": png,
    "/tmp/a.wav": audio,
    "/tmp/a.inknote": new TextEncoder().encode(
      notePacket("收到单条", mediaURL("图片", png)),
    ),
  };
  const reader = pending<Uint8Array>();
  const { app, media } = setup({
    readBytes: async (path) => files[path] ?? reader.promise,
  });
  const drop = (name: string) =>
    media.drop({ uris: ["file:///tmp/" + name], links: [] }, app.draft);
  await drop("图.png");
  expect(media.pending()?.type).toBe("图片");
  await drop("a.wav");
  expect(media.pending()?.type).toBe("语音");
  await drop("a.inknote");
  expect(media.pending()?.type).toBe("语音");
  media.reset();
  await drop("a.inknote");
  expect(app.draft()).toBe("收到单条");
  expect(media.pending()?.type).toBe("图片");
  const next = drop("b.wav");
  await Promise.resolve();
  media.invalidate();
  reader.resolve(audio);
  await next;
  expect(media.pending()?.type).toBe("图片");
  await drop("bad.txt");
  expect(app.message()).toBe(dropTip);
  expect(app.draft()).toBe("收到单条");
});
test("文本输入框接收到文件路径时提示改选文件，灵感页和首页不保存路径", async () => {
  const a = await load();
  await a.type("id:homeNote", "/tmp/one.wav");
  await a.waitFor(dropTip);
  await a.keyboard.press("tab");
  await a.press("灵感素材");
  for (const name of ["two.mp3", "画像.png", "手机.inknote"]) {
    await a.type("id:spark", "file:///tmp/" + name);
    await a.waitFor(dropTip);
    expect(a.value("id:spark")).toBe("");
  }
  await a.press("保存灵感");
  await a.waitFor("请输入灵感内容");
  await a.wait(450);
  expect(a.storage()["library.v1"].includes("/tmp/")).toBe(false);
});
test("Linux 检查未发现插件但播放器可用，草稿与已保存附件均直接播放且不改稿", async () => {
  const bytes = wave(0.1, () => 0.1),
    calls: string[] = [];
  const { media, app, session, id } = setup({
    readBytes: async () => bytes,
    voiceCheck: async (format) => {
      calls.push("inspect");
      return checkAudio(format, async () => false);
    },
    playSpeech: (audio) => {
      calls.push(audio.format);
      return { done: Promise.resolve(true), stop() {} };
    },
  });
  const before = JSON.stringify(session.data());
  app.draft.set("原始草稿");
  media.restore({ type: "语音", bytes });
  await media.play();
  await media.play({ type: "语音", id });
  expect(calls).toEqual(["wav", "wav"]);
  expect(app.message()).toBe("");
  expect(media.playing()).toBe(false);
  expect(media.pending()?.bytes).toBe(bytes);
  expect(app.draft()).toBe("原始草稿");
  expect(JSON.stringify(session.data())).toBe(before);
});

test("首个解码故障和释放告警同时保留，草稿可用且新播放被拦截", async () => {
  const bytes = wave(0.1, () => 0.1);
  let plays = 0;
  const { media, app } = setup({
    playSpeech: () => {
      plays++;
      return { done: Promise.resolve(false), stop() {}, failure: () => 9, released: () => false };
    },
    voiceCheck: async () => "其他错误",
  });
  app.draft.set("原稿");
  media.restore({ type: "语音", bytes });
  await media.play();
  expect(app.message().startsWith("语音解码失败")).toBe(true);
  expect(app.message().includes("释放未确认")).toBe(true);
  expect(app.message().includes("其他错误")).toBe(false);
  await media.play();
  expect(plays).toBe(1);
  expect(media.pending()?.bytes).toBe(bytes);
  expect(app.draft()).toBe("原稿");
});

test("Linux 只在播放失败后诊断，区分缺失、工具异常、输出问题和重试成功", async () => {
  let status = "missing";
  const calls: string[] = [];
  const { media, app } = setup({
    voiceCheck: async (format) => {
      calls.push("inspect " + format);
      if (status === "unknown") throw Error();
      return checkAudio(format, async () => status !== "missing");
    },
    playSpeech: () => {
      calls.push("play");
      return { done: Promise.resolve(status === "ok"), stop() {} };
    },
  });
  media.restore({ type: "语音", bytes: wave(0.1, () => 0.1) });
  await media.play();
  expect(calls).toEqual(["play", "inspect wav"]);
  expect(app.message().includes("wavparse")).toBe(true);
  expect(app.message().includes("gst-plugins-good")).toBe(true);
  status = "unknown";
  await media.play();
  expect(app.message().includes(audioUnknown)).toBe(true);
  status = "failed";
  await media.play();
  expect(app.message().includes("音频设备")).toBe(true);
  expect(app.message().includes("gst-plugins-good")).toBe(false);
  status = "ok";
  await media.play();
  expect(app.message()).toBe("");
  expect(calls.filter((c) => c === "play").length).toBe(4);
  expect(calls.filter((c) => c.startsWith("inspect")).length).toBe(3);
});

test("主动停止不报错，切书或新播放后旧诊断不得覆盖状态，损坏附件不查插件", async () => {
  const delayed = pending<string>(),
    probes = [pending<void>(), pending<void>()];
  let checks = 0,
    plays = 0;
  const { media, app, change, id } = setup({
    voiceCheck: async () => {
      probes[checks++]?.resolve();
      return plays ? delayed.promise : "";
    },
    playSpeech: () => {
      plays++;
      return { done: Promise.resolve(plays === 3), stop() {} };
    },
  });
  media.restore({ type: "语音", bytes: wave(0.1, () => 0.1) });
  const stopped = media.play();
  media.stop();
  await stopped;
  expect(checks).toBe(0);
  expect(app.message()).toBe("");
  const action = media.play();
  await probes[0].promise;
  expect(checks).toBe(1);
  expect(media.playing()).toBe(false);
  await media.play();
  expect(plays).toBe(3);
  expect(checks).toBe(1);
  const stale = media.play();
  await probes[1].promise;
  expect(checks).toBe(2);
  change(1);
  app.message.set("乙书提示");
  delayed.resolve("过期提示");
  await Promise.all([action, stale]);
  expect(app.message()).toBe("乙书提示");
  await media.play({ type: "语音", id });
  expect(app.message()).toBe("无法读取语音，请重新导入");
  expect(checks).toBe(2);
  expect(plays).toBe(4);
  expect(media.playing()).toBe(false);
});

test("带图共享被逐条收回后仅目标书可冷启读图，不重新绑定先前分享", async () => {
  const a = await load();
  await a.press("灵感素材");
  await a.type("id:spark", "海边灯塔");
  a.onPick(() => [{ name: "light.png", data: png }]);
  await a.press("添加图片");
  await a.waitFor("移除附件");
  await a.press("保存灵感");
  await a.waitFor("查看图片");
  await a.press("id:sparkShare-0");
  await a.press("确认共享到全库");
  await a.wait(570);
  const disk = a.storage(),
    data = decode(disk["library.v1"]);
  // Reproduce an old library that has only the shared copy.
  data.books[0].cards = [];
  delete data.inspirations[0].sparkShared;
  const old = await load(data, disk);
  await old.press("灵感素材");
  await old.press("只看本书");
  await old.press("核对全库共享");
  await old.press("id:reclaim-0");
  await old.press("确认收回到《甲书》");
  await old.waitFor("已收回本书，全库不再显示这条灵感");
  await old.press("结束核对");
  await old.waitFor("查看全库灵感");
  const saved = old.storage(),
    lib = decode(saved["library.v1"]);
  expect(lib.inspirations.length).toBe(0);
  const mine = await load(lib, saved);
  await mine.press("灵感素材");
  await mine.press("查看图片");
  await mine.waitFor("收起图片");
  const other = await load({ ...lib, index: 1 }, saved);
  await other.press("灵感素材");
  await other.waitFor("灵感列表");
  expect(other.shows("海边灯塔")).toBe(false);
  expect(other.shows("查看图片")).toBe(false);
  expect(
    old.requests().length + mine.requests().length + other.requests().length,
  ).toBe(0);
});

for (const replacement of ["restore", "picker", "drop"]) {
  test("更换附件后旧语音诊断不覆盖新提示 · " + replacement, async () => {
    const delayed = pending<string>(),
      started = pending<void>();
    const { app, media } = setup({
      voiceCheck: async () => {
        started.resolve();
        return delayed.promise;
      },
      playSpeech: () => ({ done: Promise.resolve(false), stop() {} }),
      pick: async () =>
        ({
          name: "bad.png",
          file: {
            size: 2,
            arrayBuffer: async () => new Uint8Array([1, 2]).buffer,
          },
        }) as never,
    });
    media.restore({ type: "语音", bytes: wave(0.1, () => 0.1) });
    const old = media.play();
    await started.promise;
    if (replacement === "restore") {
      media.restore({ type: "图片", bytes: png });
      app.message.set("新草稿已恢复");
    } else if (replacement === "picker") await media.pick("图片", app.draft);
    else
      await media.drop({ uris: ["file:///tmp/x.ext"], links: [] }, app.draft);
    const notice = app.message();
    expect(!!notice).toBe(true);
    delayed.resolve("旧诊断");
    await old;
    expect(app.message()).toBe(notice);
    expect(media.pending()?.type).toBe(
      replacement === "restore" ? "图片" : "语音",
    );
  });
}

test("选择器仍打开时旧诊断失效，即使后来选到有效图片也不留旧提示", async () => {
  const picker = pending<Awaited<ReturnType<Desktop["pick"]>>>(),
    delayed = pending<string>(),
    started = pending<void>();
  const { app, media } = setup({
    voiceCheck: async () => {
      started.resolve();
      return delayed.promise;
    },
    playSpeech: () => ({ done: Promise.resolve(false), stop() {} }),
    pick: () => picker.promise,
  });
  media.restore({ type: "语音", bytes: wave(0.1, () => 0.1) });
  const old = media.play();
  await started.promise;
  const replacing = media.pick("图片", app.draft);
  delayed.resolve("旧诊断");
  await old;
  const during = app.message();
  picker.resolve({
    name: "new.png",
    file: { size: png.length, arrayBuffer: async () => png.buffer },
  } as never);
  await replacing;
  expect(media.pending()?.type).toBe("图片");
  expect(during).toBe("");
  expect(app.message()).toBe("");
});

test("甲书启动期间切书取消，乙书重播不接收旧进度或迟到的失败", async () => {
  const players: {
    done: ReturnType<typeof pending<boolean>>;
    progress?: (seconds: number) => void;
    stopped: boolean;
  }[] = [];
  const { change, app, media } = setup({
    playSpeech: (_audio, _rate, _volume, progress) => {
      const item = { done: pending<boolean>(), progress, stopped: false };
      players.push(item);
      return {
        done: item.done.promise,
        stop() {
          item.stopped = true;
        },
      };
    },
  });
  const bytes = wave(0.1, () => 0.1);
  media.restore({ type: "语音", bytes });
  const first = media.play();
  change(1);
  expect(players[0].stopped).toBe(true);
  media.restore({ type: "语音", bytes });
  const second = media.play();
  players[0].progress?.(2);
  players[0].done.resolve(false);
  await first;
  expect(media.playing()).toBe(true);
  expect(typeof players[1].progress).toBe("function");
  expect(media.started()).toBe(false);
  expect(media.playingFor()).toBe(true);
  expect(app.message()).toBe("");
  players[1].progress?.(0.25);
  expect(media.started()).toBe(true);
  players[1].done.resolve(true);
  await second;
  expect(media.playing()).toBe(false);
  expect(app.message()).toBe("");
});

test("同名甲书共享带图原件，乙书两轮撤销都不接收私有副本", async () => {
  const books = library();
  books.books[1].name = books.books[0].name;
  let a = await load(books);
  await a.press("灵感素材");
  await a.type("id:spark", "灯塔原件");
  a.onPick(() => [{ name: "light.png", data: png }]);
  await a.press("添加图片");
  await a.waitFor("移除附件");
  await a.press("保存灵感");
  await a.waitFor("查看图片");
  for (let i = 0; i < 2; i++) {
    await a.press("id:sparkShare-0");
    await a.press("确认共享到全库");
    await a.waitFor("已共享一份到全库，本书原件保留");
    await a.wait(600);
    const disk = a.storage(), before = decode(disk["library.v1"]);
    expect(before.books[0].cards.length).toBe(1);
    expect(before.inspirations.length).toBe(1);
    expect(before.inspirations[0].sparkShared).toBe(true);
    expect(before.inspirations[0].sparkMedia?.id).toBe(before.books[0].cards[0].sparkMedia?.id);
    const b = await load({ ...before, index: 1 }, disk);
    await b.press("灵感素材");
    await b.press("核对全库共享");
    await b.press("撤销共享");
    await b.press("取消撤销");
    expect(decode(b.storage()["library.v1"]).inspirations.length).toBe(1);
    await b.press("撤销共享");
    await b.press("确认撤销并移除共享副本");
    await b.waitFor("已撤销共享，未更改任何作品");
    const saved = b.storage(), after = decode(saved["library.v1"]);
    expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
    expect(after.inspirations.length).toBe(0);
    expect(after.books.map(x => x.cards)).toEqual(before.books.map(x => x.cards));
    expect(after.books[1].cards.length).toBe(0);
    a = await load({ ...after, index: 0 }, saved);
    await a.press("灵感素材");
    await a.press("查看图片");
    await a.waitFor("收起图片");
  }
});

test("书架实际切到乙书撤销甲书分享，不按当前作品归属", async () => {
  const a = await load();
  await a.press("灵感素材");
  await a.type("id:spark", "甲书专属原件");
  await a.press("保存灵感");
  await a.waitFor("甲书专属原件");
  await a.press("id:sparkShare-0");
  await a.press("确认共享到全库");
  await a.waitFor("已共享一份到全库，本书原件保留");
  await a.press("返回首页");
  await a.press("我的作品");
  await a.press("乙书");
  await a.press("书架");
  await a.press("灵感素材");
  await a.press("核对全库共享");
  await a.press("撤销共享");
  await a.waitFor("仅移除这份共享副本，保留《甲书》中一致的原件及附件。");
  await a.press("确认撤销并移除共享副本");
  await a.waitFor("已撤销共享，未更改任何作品");
  const saved = decode(a.storage()["library.v1"]);
  expect(saved.index).toBe(1);
  expect(saved.books[0].cards.map(c => c.content)).toEqual(["甲书专属原件"]);
  expect(saved.books[1].cards.length).toBe(0);
  expect(saved.inspirations.length).toBe(0);
});

for (const pinned of [false, true]) for (const custom of [false, true]) {
  test("本书置顶不外传，旧题逐字保留，两轮原书即时与同名乙书冷启撤销 " + pinned + "/" + custom, async () => {
    let data = library();
    data.books[1].name = data.books[0].name;
    const content = "灯塔 #海岸", title = custom ? "  旧题  " : content;
    data.books[0].cards.push({
      kind: "灵感", title, content, removed: false,
      tag: "海岸", sparkTagIndependent: true,
    });
    let link = "";
    for (let round = 0; round < 2; round++) {
      const a = await load({ ...data, index: 0 });
      await a.press("灵感素材");
      if (pinned && !round) await a.press("置顶");
      await a.press("id:sparkShare-0");
      await a.press("确认共享到全库");
      await a.waitFor("已共享一份到全库，本书原件保留");
      await a.wait(600);
      const disk = a.storage(), shared = decode(disk["library.v1"]);
      expect(shared.inspirations.length).toBe(1);
      const copy = shared.inspirations[0], source = shared.books[0].cards[0];
      expect(copy.title).toBe(title);
      expect(copy.content).toBe(content);
      expect(copy.tag).toBe("海岸");
      expect(copy.sparkTagIndependent).toBe(true);
      expect(!!copy.pinned).toBe(false);
      expect(!!source.pinned).toBe(pinned);
      expect(copy.sparkSourceBook).toBe(shared.books[0].localBookId);
      expect(copy.sparkLink).toBe(source.sparkLink);
      expect(!!copy.sparkLink && copy.sparkLink !== link).toBe(true);
      link = copy.sparkLink!;
      const actor = round ? await load({ ...shared, index: 1 }, disk) : a;
      if (round) await actor.press("灵感素材");
      await actor.press("核对全库共享");
      await actor.press("撤销共享");
      await actor.press("确认撤销并移除共享副本");
      await actor.waitFor("已撤销共享，未更改任何作品");
      const saved = actor.storage();
      expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
      data = decode(saved["library.v1"]);
      expect(data.inspirations.length).toBe(0);
      expect(data.books.map(b => b.cards.length)).toEqual([1, 0]);
      expect(data.books[0].cards[0]).toEqual(source);
    }
  });
}

for (const [width, height] of [[540, 880], [430, 860]]) {
  test("带图分享与导出前说明完整，取消不写入 " + width, async () => {
    const a = await load();
    await a.setViewport(width, height);
    await a.press("灵感素材");
    await a.type("id:spark", "A04-SEABIRD");
    a.onPick(() => [{ name: "sea.png", data: png }]);
    await a.press("添加图片");
    await a.waitFor("移除附件");
    await a.press("保存灵感");
    await a.waitFor("查看图片");
    await a.wait(600);
    const before = { ...a.storage() };
    const share = "id:sparkShare-0";
    for (const action of ["返回不分享", "导出单条灵感包", "确认共享到全库"]) {
      await a.press(share);
      await a.waitFor("允许跨书引用文字及用于灵感生成。");
      await a.wheel(share, { y: 540 });
      await a.wait(300);
      const panel = a.layout("id:sparkReview")!, card = a.layout("id:inspirationCard0")!;
      const left = Math.max(0, panel.x, card.x);
      const right = Math.min(width, panel.x + panel.width, card.x + card.width);
      for (const id of ["id:sparkRisk", "id:sparkScopeNotice", "id:sparkUse",
        "id:sparkPlain", "返回不分享", "确认共享到全库", "导出单条灵感包"]) {
        const r = a.layout(id)!;
        expect(r.width > 0 && r.height > 0 && r.x >= left && r.x + r.width <= right).toBe(true);
        expect(r.y >= panel.y && r.y >= 0 && r.y + r.height <= Math.min(height, panel.y + panel.height)).toBe(true);
        expect(r.clipped).toBe(false);
      }
      const last = a.layout("id:sparkPlain")!;
      expect(last.y + last.height <= a.layout("返回不分享")!.y).toBe(true);
      await a.press(action);
      if (action === "返回不分享") {
        expect(a.shows("确认共享到全库")).toBe(false);
        expect(a.storage()).toEqual(before);
      } else if (action === "导出单条灵感包") {
        // Storage-only harness has no data directory.
        await a.waitFor("分享未完成，请检查附件、内容长度和文件夹权限后重试");
        expect(a.storage()["library.v1"]).toBe(before["library.v1"]);
      } else {
        await a.waitFor("已共享一份到全库，本书原件保留");
        await a.wait(600);
        const saved = decode(a.storage()["library.v1"]);
        expect(saved.inspirations.length).toBe(1);
        expect(saved.inspirations[0].sparkMedia?.id).toBe(saved.books[0].cards[0].sparkMedia?.id);
      }
    }
  });
}

test("带图单条包取消零写入，确认仅导出一次并回读，不新增共享", async () => {
  const files = new Map<string, string>(), reveals: string[] = [];
  const { session, media, id } = setup({
    atomic: async (path, value) => { files.set(path, String(value)); },
    readText: async path => files.get(path)!,
    reveal: async path => { reveals.push(path); },
  });
  const card = newInspiration("A04-SEABIRD", "海岸");
  card.sparkMedia = { type: "图片", id };
  session.b().cards.push(card);
  const cancelled = media.review(card);
  cancelled.cancel();
  expect(await cancelled.confirm("file")).toBe(false);
  expect(files.size).toBe(0);
  expect(await media.review(card).confirm("file")).toBe(true);
  expect(files.size).toBe(1);
  expect(reveals.length).toBe(1);
  const packet = JSON.parse(files.get(reveals[0])!);
  expect(packet.content).toBe(card.content);
  expect(packet.tag).toBe("海岸");
  expect(packet.media.includes(pixel)).toBe(true);
  expect(session.data().inspirations.length).toBe(0);
});

test("桌面选图时初始化依赖变化不换页，连续取消及坏图保留已有附件", async () => {
  const raw = JSON.stringify(library());
  const a = await open("./PickerWindow.tsx", {
    width: 540, height: 880, platform: "linux", network: {},
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("灵感素材");
  await a.type("id:spark", "A04-SEABIRD");
  const before = { ...a.storage() };
  let calls = 0;
  a.onPick(() => {
    calls++;
    if (calls === 1) return [{ name: "pixel.png", data: png }];
    if (calls === 4) return [{ name: "bad.png", data: new Uint8Array(3) }];
    return [];
  });
  for (let i = 1; i <= 4; i++) {
    await a.press("添加图片");
    await a.wait(250);
    expect(calls).toBe(i);
    expect(a.value("id:spark")).toBe("A04-SEABIRD");
    expect(a.shows("移除附件")).toBe(true);
  }
  expect(a.storage()).toEqual(before);
  await a.setViewport(430, 860);
  expect(a.value("id:spark")).toBe("A04-SEABIRD");
  await a.type("id:spark", "Z");
  expect(a.value("id:spark")).toBe("A04-SEABIRDZ");
  expect(a.shows("12/500")).toBe(true);
  // NSH persists the window bounds on resize. No other key should change.
  const after = a.storage();
  const geometry = JSON.parse(before["nsh.window:main"]);
  geometry.bounds.size = { width: 430, height: 860 };
  expect(JSON.parse(after["nsh.window:main"])).toEqual(geometry);
  expect({ ...after, "nsh.window:main": before["nsh.window:main"] }).toEqual(before);
});

test("同名书待选图时续写、并发、换书及离页不接收过期结果", async () => {
  let next = pending<Awaited<ReturnType<Desktop["pick"]>>>();
  let calls = 0, writes = 0;
  const { session, media, app, change } = setup({
    pick: () => { calls++; return next.promise; },
    atomic: async () => { writes++; },
  });
  session.data().books[1].name = session.b().name;
  const item = { name: "pixel.png", file: {
    size: png.length, text: async () => "", arrayBuffer: async () => png.slice().buffer,
  }};
  app.draft.set("A04-SEABIRD");
  const first = media.pick("图片", app.draft);
  await media.pick("图片", app.draft);
  expect(calls).toBe(1);
  app.draft.set("A04-SEABIRDZ");
  next.resolve(item);
  await first;
  expect(app.draft()).toBe("A04-SEABIRDZ");
  const original = media.pending();
  expect(original?.type).toBe("图片");
  for (const route of ["switch", "leave", "error"]) {
    next = pending<Awaited<ReturnType<Desktop["pick"]>>>();
    const late = media.pick("图片", app.draft);
    if (route === "switch") {
      change(1);
      expect(app.draft()).toBe("");
      app.draft.set("乙");
    } else if (route === "leave") media.invalidate();
    next.resolve(route === "error" ? {name: "missing", file: null} : item);
    await late;
    if (route === "switch") {
      expect(media.pending()).toBe(undefined);
      expect(app.draft()).toBe("乙");
      change(0);
    }
    expect(media.pending()).toBe(original);
    expect(app.draft()).toBe("A04-SEABIRDZ");
  }
  expect(writes).toBe(0);
  expect(session.data().books.map(b => b.cards.length)).toEqual([0, 0]);
});

test("Linux 两种来源及保存附件按字节只走一条路径，输出故障不回退", async () => {
  const bytes = monoPcm(80, 16000);
  bytes[44] = 39;
  const sent: Uint8Array[] = [];
  let result = -1, other = 0;
  const { app, media, id } = setup({
    sparkOutput: {
      play(file) { sent.push(file); return sent.length; },
      poll: () => result,
    },
    readBytes: async () => bytes,
    playSpeech() { other++; return { done: Promise.resolve(true), stop() {} }; },
    voiceCheck: async () => { other++; return "wavparse"; },
  });
  app.draft.set("原稿");
  for (const recorded of [true, false]) {
    media.restore({ type: "语音", bytes, recorded });
    await media.play();
    await media.play({ type: "语音", id });
  }
  expect(sent.length).toBe(4);
  expect(sent.every(file => file === bytes && file[44] === 39)).toBe(true);
  result = -7;
  await media.play();
  expect(app.message().includes("正忙")).toBe(true);
  result = -5;
  await media.play();
  media.restore({ type: "语音", bytes: wave(0.1, () => 0) });
  await media.play();
  expect(app.message().includes("释放未确认")).toBe(true);
  expect(other).toBe(0);
  expect(sent.length).toBe(6);
  expect(app.draft()).toBe("原稿");
});

test("Linux 旧播放器释放前取消中间请求，切书使未启动的 PCM 失效", async () => {
  const calls: string[] = [];
  const gate = pending<boolean>();
  const { media, change, id, app } = setup({
    readBytes: async () => monoPcm(80, 16000),
    sparkOutput: {
      play() { calls.push("pcm"); return 1; },
      poll: () => -1,
    },
    playSpeech() {
      calls.push("media");
      return { done: gate.promise, stop() { calls.push("stop"); } };
    },
  });
  media.restore({ type: "语音", bytes: wave(0.1, () => 0) });
  const first = media.play();
  const second = media.play({ type: "语音", id });
  const last = media.play({ type: "语音", id });
  expect(calls).toEqual(["media", "stop"]);
  change(1);
  app.message.set("乙书");
  gate.resolve(false);
  await Promise.all([first, second, last]);
  expect(calls).toEqual(["media", "stop"]);
  expect(app.message()).toBe("乙书");
  await media.play({ type: "语音", id });
  expect(calls).toEqual(["media", "stop", "pcm"]);
});

test("连续停止或取消排队后仍报告第一次销毁失败，切书不覆盖新稿", async () => {
  for (const switchBook of [true, false]) {
    const warnings: string[] = [];
    const gate = pending<boolean>();
    let plays = 0, stops = 0;
    const { media, app, change, id } = setup({
      audioWarning: text => warnings.push(text),
      playSpeech() {
        plays++;
        return { done: gate.promise, stop: () => stops++, released: () => false };
      },
    });
    const bytes = monoPcm(320, 16000);
    media.restore({ recorded: true, type: "语音", bytes });
    app.draft.set("甲书原稿");
    const first = media.play();
    media.stop();
    const queued = media.play({ type: "语音", id });
    media.stop();
    media.stop();
    if (switchBook) {
      change(1);
      app.draft.set("乙书新稿");
      app.message.set("乙书提示");
    }
    gate.resolve(false);
    await Promise.all([first, queued]);
    expect(warnings.length).toBe(2);
    expect(warnings[0].includes("正在停止")).toBe(true);
    expect(warnings[1].includes("释放未确认")).toBe(true);
    if (switchBook) {
      expect(app.draft()).toBe("乙书新稿");
      expect(app.message()).toBe("乙书提示");
      change(0);
    }
    expect(app.draft()).toBe("甲书原稿");
    expect(media.pending()?.bytes).toBe(bytes);
    await media.play();
    expect(warnings.at(-1)?.includes("释放未确认")).toBe(true);
    expect([plays, stops]).toEqual([1, 1]);
  }
});

test("书架选书必须等停播回执，迟返不执行旧选书或覆盖续写", async () => {
  for (const released of [true, false]) {
    const gate = pending<boolean>();
    const notices: string[] = [];
    let stops = 0;
    const { media, app, session } = setup({
      audioWarning: text => notices.push(text),
      playSpeech: () => ({ done: gate.promise, stop: () => stops++, released: () => released }),
    });
    const { books } = session.data();
    books[1].name = books[0].name;
    const old = session.b();
    const bytes = wave(0.2, () => 0);
    media.restore({ type: "语音", bytes });
    app.draft.set("原稿");
    const task = media.play();
    expect(session.canChangeBook()).toBe(false);
    expect(session.canChangeBook()).toBe(false);
    expect(stops).toBe(1);
    expect(notices[0].includes("正在停止")).toBe(true);
    app.draft.set("继续编辑");
    gate.resolve(false);
    await task;
    expect(session.b()).toBe(old);
    expect(app.draft()).toBe("继续编辑");
    expect(media.pending()?.bytes).toBe(bytes);
    expect(session.canChangeBook()).toBe(released);
    if (!released) expect(notices.at(-1)?.includes("未确认")).toBe(true);
  }
});
