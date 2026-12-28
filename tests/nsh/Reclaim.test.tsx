import { open, test, expect } from "nsh/test";
import { initial, decode, book } from "../../src/core/library";
import { newInspiration } from "../../src/core/inspiration";
import { createContext } from "../../src/state/context";
import { createSession } from "../../src/state/session";
import { sparkTransfer } from "../../src/state/sparkTransfer";
import type { Desktop } from "../../src/persistence/ports";
function sample() {
  const data = initial();
  data.books[0].name = "同名";
  const second = { ...book(2), name: "同名", localBookId: 2 };
  second.cards.push(newInspiration("外书私有甲"));
  data.books.push(second);
  data.books[0].cards.push(newInspiration("本书原件"));
  data.inspirations.push(newInspiration("保留共享"), {
    ...newInspiration("共享错放"),
    sparkUpdated: 10,
    pinned: true,
    sparkMedia: { id: "a".repeat(64), type: "图片" },
  });
  return data;
}
async function view(data = sample()) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    platform: "linux",
    width: 540,
    height: 680,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("灵感素材");
  return a;
}
test("旧版条目需逐条核对，取消无修改，单条收回后双书冷启隔离且保留附件标识", async () => {
  const l = sample(),
    a = await view(l);
  expect(a.shows("外书私有甲")).toBe(false);
  expect(a.shows("核对全库共享")).toBe(true);
  await a.press("核对全库共享");
  expect(a.shows("本书原件")).toBe(false);
  await a.press("id:reclaim-0");
  await a.waitFor("确认收回到《同名 #1》");
  await a.press("取消收回");
  expect(decode(a.storage()["library.v1"]).inspirations.length).toBe(2);
  await a.press("id:reclaim-0");
  await a.press("确认收回到《同名 #1》");
  await a.waitFor("已收回本书，全库不再显示这条灵感");
  const disk = a.storage();
  expect(disk["library.v1"]).toBe(disk["library.v1.backup"]);
  const now = decode(disk["library.v1"]);
  expect(now.inspirations.map((c) => c.content)).toEqual(["保留共享"]);
  expect(now.books[0].cards[1].sparkMedia?.id).toBe("a".repeat(64));
  expect(now.books[1].cards).toEqual(decode(JSON.stringify(l)).books[1].cards);
  const b = await view({ ...now, index: 1 });
  await b.waitFor("保留共享");
  expect(b.shows("共享错放")).toBe(false);
  await b.press("查看废稿");
  expect(b.shows("共享错放")).toBe(false);
  const c = await view(now);
  await c.press("只看本书");
  await c.waitFor("共享错放");
  expect(a.requests().length + b.requests().length + c.requests().length).toBe(
    0,
  );
});

import {
  inspirationKey,
  saveInspirations,
} from "../../src/exchange/inspirations";
test("全库废稿收回仍为私有废稿，原包导出只移除核对过的来源记录", async () => {
  const data = sample(),
    origin = { source: "e".repeat(64), batch: "demo", id: 19 };
  Object.assign(data.inspirations[1], { sparkOrigin: origin, removed: true });
  const a = await view(data);
  await a.press("核对全库共享");
  await a.press("查看废稿");
  await a.press("id:reclaim-0");
  await a.press("确认收回到《同名 #1》");
  await a.waitFor("已收回本书，全库不再显示这条灵感");
  const now = decode(a.storage()["library.v1"]);
  expect(now.books[0].cards[1].removed).toBe(true);
  expect(now.books[0].cards[1].sparkOrigin).toBe(undefined);
  expect(JSON.stringify(now.inspirations).includes("共享错放")).toBe(false);
  expect(now.inspirations[1].sparkMedia).toBe(undefined);
  const settings = {
    [inspirationKey]: JSON.stringify([
      { id: 19, content: "共享错放" },
      { id: 28, content: "其他记录" },
    ]),
  };
  saveInspirations(settings, now.inspirations, origin, false);
  expect(JSON.parse(settings[inspirationKey])).toEqual([
    { id: 28, content: "其他记录" },
  ]);
  const b = await view({ ...now, index: 1 });
  await b.press("核对全库共享");
  await b.press("查看废稿");
  expect(b.shows("暂无废稿")).toBe(true);
});
test("切书、过期、撤销和保存失败不会错移或报成功，恢复写入可重试", async () => {
  const files = new Map<string, string>();
  let fail = true,
    notice = "";
  const disk = {
    dataDir: "",
    fingerprint: (text: string) => String(text.length),
    storage: {
      setItem: async (k: string, v: string) => {
        if (fail) throw Error("full");
        files.set(k, v);
      },
      getItem: async (k: string) => files.get(k) ?? null,
    },
  } as unknown as Desktop;
  const s = createSession(disk);
  s.data.set(sample());
  s.ready.set(true);
  s.loading.set(false);
  const m = sparkTransfer(disk, s, (v) => (notice = v)),
    c = s.data().inspirations[1];
  let old = m.reclaim(c);
  s.data.set({ ...s.data(), index: 1 });
  expect(await old.confirm()).toBe(false);
  s.data.set({ ...s.data(), index: 0 });
  old = m.reclaim(c);
  m.invalidate();
  expect(await old.confirm()).toBe(false);
  old = m.reclaim(c);
  c.content = "修订";
  expect(await old.confirm()).toBe(false);
  old = m.reclaim(c);
  old.cancel();
  expect(await old.confirm()).toBe(false);
  expect(s.data().inspirations.length).toBe(2);
  const action = m.reclaim(c);
  expect(await action.confirm()).toBe(false);
  expect(notice.includes("重试保存")).toBe(true);
  expect(await action.confirm()).toBe(false);
  fail = false;
  s.repo.save(s.data());
  await s.repo.drain();
  const stored = decode(files.get("library.v1")!);
  expect(stored.inspirations.length).toBe(1);
  expect(stored.books[0].cards.length).toBe(2);
  expect(stored.books[0].cards[1].content).toBe("修订");
});

test("临时核对和查看废稿不扩大原本只看本书的列表，离开忘记旧确认", async () => {
  const a = await view();
  await a.press("只看本书");
  await a.press("核对全库共享");
  await a.waitFor("共享错放");
  await a.press("查看废稿");
  await a.press("返回在用");
  await a.press("结束核对");
  expect(a.shows("共享错放")).toBe(false);
  await a.waitFor("本书原件");
  await a.press("核对全库共享");
  await a.press("id:reclaim-0");
  await a.waitFor("确认收回到《同名 #1》");
  await a.press("返回首页");
  await a.press("灵感素材");
  await a.waitFor("查看全库灵感");
  expect(a.shows("共享错放")).toBe(false);
  await a.press("核对全库共享");
  expect(a.shows("确认收回到《同名 #1》")).toBe(false);
  expect(decode(a.storage()["library.v1"]).inspirations.length).toBe(2);
});

function linked() {
  const data = sample();
  const original = data.books[0].cards[0];
  original.sparkLink = crypto.randomUUID();
  original.tag = "独立签";
  original.sparkMedia = { id: "a".repeat(64), type: "图片" };
  data.inspirations = [{ ...original, sparkShared: true, sparkSourceBook: 1 }];
  data.index = 1;
  return decode(JSON.stringify(data));
}

test("窄窗同名书按身份核对，独改必须明确选书，取消不写入", async () => {
  const data = linked();
  data.inspirations[0].content = "唯一改稿";
  data.inspirations[0].title = "  独立标题  ";
  const a = await view(data);
  await a.setViewport(430, 780);
  await a.press("核对全库共享");
  await a.press("撤销共享");
  expect(a.enabled("保留为私有并撤销")).toBe(false);
  await a.press("保留到《同名 #1》");
  await a.press("取消撤销");
  expect(decode(a.storage()["library.v1"]).inspirations[0].content).toBe("唯一改稿");
  await a.press("撤销共享");
  expect(a.enabled("保留为私有并撤销")).toBe(false);
  await a.press("保留到《同名 #1》");
  await a.press("保留为私有并撤销");
  await a.waitFor("已保留为私有并撤销共享 · 同名 #1");
  const saved = decode(a.storage()["library.v1"]);
  expect(saved.books[0].cards[1].content).toBe("唯一改稿");
  expect(saved.books[0].cards[1].title).toBe("  独立标题  ");
  expect(saved.books[0].cards[0]).toEqual(data.books[0].cards[0]);
  expect(saved.books[1].cards).toEqual(data.books[1].cards);
  expect(saved.inspirations.length).toBe(0);
});

test("同文异卡、删除、附件或标签改变、旧共享无标识均不能直接移除", async () => {
  const s = createSession({} as Desktop);
  s.ready.set(true);
  s.loading.set(false);
  const media = sparkTransfer({} as Desktop, s, () => {});
  for (const mode of ["异卡", "删除", "标题", "全库置顶", "附件", "标签", "旧共享", "重复标识"]) {
    const data = linked(), c = data.books[0].cards[0];
    s.data.set(data);
    const stale = media.reclaim(data.inspirations[0]);
    expect(stale.needsTarget).toBe(false);
    if (mode === "异卡") data.books[0].cards[0] = {...c, sparkLink: crypto.randomUUID()};
    if (mode === "删除") c.removed = true;
    if (mode === "标题") data.inspirations[0].title = "独改";
    if (mode === "全库置顶") data.inspirations[0].pinned = true;
    if (mode === "附件") c.sparkMedia = { type: "图片", id: "b".repeat(64) };
    if (mode === "标签") c.tag = "改签";
    if (mode === "旧共享") delete data.inspirations[0].sparkLink;
    if (mode === "重复标识") data.books[0].cards.push({...c});
    expect(await stale.confirm()).toBe(false);
    const action = media.reclaim(data.inspirations[0]);
    expect(action.needsTarget).toBe(true);
    expect(await action.confirm()).toBe(false);
    expect(data.inspirations.length).toBe(1);
  }
});

for (const key of ["library.v1", "library.v1.backup"]) {
  test("保留失败只重试持久化，不重复建卡，冷启及仅副恢复 " + key, async () => {
    const data = linked();
    data.books[0].cards = [];
    const raw = JSON.stringify(data);
    const files = new Map([["library.v1",raw],["library.v1.backup",raw]]);
    let fail = true;
    const disk = { dataDir: "", fingerprint: (v: string) => String(v.length),
      storage: {
        getItem: async (k: string) => files.get(k) ?? null,
        setItem: async (k: string,v: string) => {
          if (fail && key === k) throw Error("full");
          files.set(k,v);
        },
        removeItem: async (k: string) => { files.delete(k); },
      },
    } as unknown as Desktop;
    const s = createSession(disk);
    s.data.set(data);
    s.ready.set(true);
    s.loading.set(false);
    const media = sparkTransfer(disk,s,()=>{});
    const context = createContext(s, () => {});
    const shared = data.inspirations[0];
    context.choose(shared);
    const request = new AbortController();
    const guard = context.watchShared(request);
    const restore = context.consume();
    const action = media.reclaim(shared);
    action.select(action.choices[0]);
    const first = action.confirm();
    expect(await action.confirm()).toBe(false);
    expect(await first).toBe(false);
    expect(request.signal.aborted).toBe(true);
    guard.release();
    restore();
    expect(context.attach(JSON.stringify({ 本轮: "核对" })).includes("本书原件")).toBe(false);
    expect(data.books[0].cards.length).toBe(1);
    fail = false;
    s.repo.save(s.data());
    await s.repo.drain();
    expect(files.get("library.v1")).toBe(files.get("library.v1.backup"));
    for (const backup of [false,true]) {
      if (backup) files.delete("library.v1");
      const loaded = (await createSession(disk).repo.load()).data;
      expect(loaded.inspirations.length).toBe(0);
      expect(loaded.books[0].cards.length).toBe(1);
      const kept = loaded.books[0].cards[0];
      expect([kept.content, kept.tag, kept.sparkMedia?.id]).toEqual(["本书原件","独立签","a".repeat(64)]);
      expect(kept.sparkShared).toBe(undefined);
    }
  });
}
