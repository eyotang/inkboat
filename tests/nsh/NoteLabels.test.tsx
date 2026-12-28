import { open, test, expect } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
import { newInspiration, reviseInspiration } from "../../src/core/inspiration";
import { createSession } from "../../src/state/session";
import { sparkTransfer } from "../../src/state/sparkTransfer";
import type { Desktop } from "../../src/persistence/ports";

function data() {
  const l = initial();
  l.books[0].name = "甲书";
  l.books[0].cards.push(
    { ...newInspiration("小船"), tag: "独立甲", sparkUpdated: 10 },
    newInspiration("#正文 水声"),
  );
  const b = { ...book(2), localBookId: 2, name: "乙书" };
  b.cards.push({ ...newInspiration("外书隐文"), tag: "外书私签" });
  l.books.push(b);
  l.inspirations.push({ ...newInspiration("共享的灯"), tag: "独立共" });
  return l;
}
async function start(lib = data(), panel = false) {
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    platform: "linux",
    width: panel ? 1120 : 550,
    height: 700,
    network: {},
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  if (panel) {
    await a.press("继续写作");
    await a.press("id:rail-灵感");
    await a.waitFor("id:inspirationPanel");
  } else {
    await a.press("灵感素材");
    await a.waitFor("灵感列表");
  }
  return a;
}
test("独立标签、本书与共享正文筛选和编辑冷启，收回后乙书看不到标签", async () => {
  const a = await start();
  expect(a.shows("#外书私签 · 1")).toBe(false);
  await a.press("#独立甲 · 1");
  expect(a.shows("共享的灯")).toBe(false);
  await a.press("小船");
  await a.type("id:inspirationEdit", "入港");
  await a.press("完成编辑");
  await a.press("#独立共 · 1");
  await a.press("共享的灯");
  await a.type("id:inspirationEdit", "亮了");
  await a.press("完成编辑");
  await a.wait(550);
  const stored = a.storage(),
    l = JSON.parse(stored["library.v1"]);
  expect(l.books[0].cards[0].content).toBe("小船入港");
  expect(l.books[0].cards[0].tag).toBe("独立甲");
  expect(l.inspirations[0].tag).toBe("独立共");
  expect(stored["library.v1"]).toBe(stored["library.v1.backup"]);
  const b = await start(l);
  await b.press("#正文 · 1");
  await b.waitFor("#正文 水声");
  await b.press("核对全库共享");
  await b.press("id:reclaim-0");
  await b.press("确认收回到《甲书》");
  await b.waitFor("已收回本书，全库不再显示这条灵感");
  const saved = decode(b.storage()["library.v1"]);
  expect(saved.books[0].cards.at(-1)?.tag).toBe("独立共");
  expect(saved.books[0].cards.at(-1)?.content).toBe("共享的灯亮了");
  const c = await start({ ...saved, index: 1 });
  expect(c.shows("#独立共 · 1")).toBe(false);
  expect(c.shows("#独立甲 · 1")).toBe(false);
  expect(c.shows("#外书私签 · 1")).toBe(true);
  expect(a.requests().length + b.requests().length + c.requests().length).toBe(
    0,
  );
});
test("写作侧栏独立标签筛选、搜索与失焦回写", async () => {
  const a = await start(data(), true);
  await a.press("id:noteFilter");
  expect(a.shows("外书私签")).toBe(false);
  await a.press("独立甲");
  await a.type("id:noteSearch", "独立甲");
  expect(a.value("id:note-0")).toBe("小船");
  await a.type("id:note-0", "进港");
  await a.press("id:writingPanelClose");
  await a.wait(550);
  const row = decode(a.storage()["library.v1"]).books[0].cards[0];
  expect([row.tag, row.content]).toEqual(["独立甲", "小船进港"]);
});
function packetDisk() {
  let raw = "";
  const disk: Pick<
    Desktop,
    "dataDir" | "atomic" | "readText" | "reveal" | "fingerprint"
  > = {
    dataDir: "/demo",
    atomic: async (_p, v) => {
      if (typeof v !== "string") throw Error();
      raw = v;
    },
    readText: async () => raw,
    reveal: async () => {},
    fingerprint: (v) => v,
  };
  return { disk: disk as Desktop, packet: () => raw };
}
test("单条分享核对标签，旧确认失效，跨端导入与同正文不同标签均保留", async () => {
  const { disk, packet } = packetDisk();
  const s = createSession(disk),
    lib = data();
  s.data.set(lib);
  s.ready.set(true);
  const m = sparkTransfer(disk, s, () => {}),
    row = lib.books[0].cards[0];
  const stale = m.review(row);
  row.tag = "新签";
  expect(await stale.confirm("file")).toBe(false);
  row.tag = "独立甲";
  expect(await m.review(row).confirm("library")).toBe(true);
  expect(lib.inspirations.at(-1)?.tag).toBe("独立甲");
  expect(await m.review(row).confirm("file")).toBe(true);
  expect(JSON.parse(packet())).toEqual({
    format: "inkboat-note/2",
    content: "小船",
    media: "",
    tag: "独立甲",
  });
  const d = data();
  d.books[0].cards[0].tag = "不同";
  const a = await start(d);
  await a.press("跨端分享");
  a.onPick(() => [
    { name: "note.inknote", data: new TextEncoder().encode(packet()) },
  ]);
  await a.press("导入灵感包");
  await a.waitFor("移除独立标签");
  expect(a.value("id:spark")).toBe("小船");
  await a.press("保存灵感");
  await a.wait(600);
  const saved = decode(a.storage()["library.v1"]).books[0].cards.filter(
    (c) => c.content === "小船",
  );
  expect(saved.map((c) => c.tag)).toEqual(["不同", "独立甲"]);
});

import { createContext } from "../../src/state/context";
import {
  emptyResource,
  saveMaterial,
  matchesResource,
} from "../../src/core/piResources";
test("写作资源管理保留标签，本轮引用也能按独立标签查找，切书不越界、不将标签夹入正文", async () => {
  const lib = data(),
    first = lib.books[0],
    base = emptyResource();
  lib.inspirations[0].sparkShared = true;
  first.resourceScopeId = crypto.randomUUID();
  const resource = saveMaterial(
    {
      ...base,
      scope: "book",
      bookId: String(first.localBookId),
      title: "星图",
      problem: "主题",
      content: "北斗",
      source: { ...base.source, title: "原创", rightsNote: "合成示例" },
      tags: ["观测标记"],
    },
    undefined,
    first.resourceScopeId,
  );
  const raw = JSON.stringify([resource]);
  const disk = {
    dataDir: null,
    storage: { getItem: async () => raw },
  } as unknown as Desktop;
  const s = createSession(disk);
  s.data.set(lib);
  s.ready.set(true);
  const context = createContext(s, () => {}, disk);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  const row = context.catalog.rows()[0];
  expect(matchesResource(row.current, "观测标记")).toBe(true);
  context.query.set("观测标记");
  expect(context.visible().map((c) => c.title)).toEqual(["星图"]);
  context.choose(context.visible()[0]);
  expect(
    context.attach(JSON.stringify({ 本轮: "查资料" })).includes("观测标记"),
  ).toBe(false);
  context.choose(context.visible()[0]);
  context.query.set("独立甲");
  expect(context.visible().map((c) => c.content)).toEqual(["小船"]);
  context.query.set("外书私签");
  expect(context.visible().length).toBe(0);
  s.data.set({ ...lib, index: 1 });
  context.query.set("观测标记");
  expect(context.visible().length).toBe(0);
  context.query.set("独立甲");
  expect(context.visible().length).toBe(0);
  context.query.set("独立共");
  expect(context.visible().map((c) => c.content)).toEqual(["共享的灯"]);
});

test("同名独立签经 v2 私有导入、分享副本与收回保留来源，去井号后他书不可见", async () => {
  const payload = {
    format: "inkboat-note/2",
    content: "#星 私有测试",
    tag: "星",
    media: "",
  };
  const a = await start();
  await a.press("跨端分享");
  a.onPick(() => [
    {
      name: "same.inknote",
      data: new TextEncoder().encode(JSON.stringify(payload)),
    },
  ]);
  await a.press("导入灵感包");
  await a.waitFor("移除独立标签");
  await a.press("保存灵感");
  await a.wait(590);
  const lib = decode(a.storage()["library.v1"]);
  const chosen = lib.books[0].cards.at(-1)!;
  expect(chosen.content).toBe(payload.content);
  const other = await start({ ...lib, index: 1 });
  expect(other.shows("#星 · 1")).toBe(false);
  const { disk, packet } = packetDisk();
  const s = createSession(disk);
  s.data.set(lib);
  s.ready.set(true);
  const transfer = sparkTransfer(disk, s, () => {});
  expect(await transfer.review(chosen).confirm("file")).toBe(true);
  expect(JSON.parse(packet())).toEqual(payload);
  expect(await transfer.review(chosen).confirm("library")).toBe(true);
  const b = await start(lib);
  await b.press("核对全库共享");
  await b.press("id:reclaim-0");
  await b.press("确认撤销并移除共享副本");
  await b.waitFor("已撤销共享，未更改任何作品");
  const saved = decode(b.storage()["library.v1"]);
  expect(saved.books[0].cards.length).toBe(lib.books[0].cards.length);
  const card = saved.books[0].cards.at(-1)!;
  expect(card.content).toBe(payload.content);
  reviseInspiration(card, "撤下井号");
  expect(card.tag).toBe("星");
  const c = await start({ ...saved, index: 1 });
  expect(c.shows("#星 · 1")).toBe(false);
  expect(c.shows("撤下井号")).toBe(false);
  expect([a, b, c, other].reduce((n, x) => n + x.requests().length, 0)).toBe(0);
});
