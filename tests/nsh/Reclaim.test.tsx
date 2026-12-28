import { open, test, expect } from "nsh/test";
import { initial, decode, book } from "../../src/core/library";
import { newInspiration } from "../../src/core/inspiration";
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
