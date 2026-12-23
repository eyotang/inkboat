import { test, expect, open } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
import { recycle } from "../../src/core/catalog";
import { exportArchive, importArchive } from "../../src/exchange/archive";
import { createCatalog } from "../../src/state/catalog";
import { createSession } from "../../src/state/session";
import type { Desktop } from "../../src/persistence/ports";

function fixture() {
  const original = initial();
  original.books[0].name = "山录";
  original.books[0].chapters[0].body = "旧时山水";
  original.books.push({ ...book(2), localBookId: 2, name: "海录" });
  original.books[1].chapters[0].body = "旧时潮汐";
  const source = exportArchive(original);
  const data = importArchive(source, "一月").data;
  recycle(data, data.books[0]);
  return { source, data };
}

test("回收站解释同批限制，恢复后两部原书可以完整导出", async () => {
  const { source, data } = fixture();
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 500,
    height: 475,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.press("回收站");
  await a.waitFor(
    "同批作品需一起导出为砚舟 ZIP 或 SQLite，不能单独彻底删除。请在导出前恢复同批作品。",
  );
  expect(a.layout("恢复作品")?.clipped).toBe(false);
  expect(a.layout("彻底删除")?.clipped).toBe(false);
  await a.press("恢复作品");
  await a.waitFor("回收站空空如也");
  await a.press("关闭");
  await a.waitFor("找到 2 部作品");
  await a.wait(430);
  const next = decode(a.storage()["library.v1"]);
  const files = exportArchive(next, source);
  expect(
    importArchive(files, "二月").data.books.map((b) => b.chapters[0].body),
  ).toEqual(["旧时山水", "旧时潮汐"]);
  expect(a.requests().length).toBe(0);
});

test("同批关联含已回收作品，状态层阻止任何单项彻底删除，独立批次不受影响", async () => {
  const { data } = fixture();
  const storage = new Map([["library.v1", JSON.stringify(data)]]);
  const stub: Pick<Desktop, "dataDir" | "fingerprint" | "storage"> = {
    dataDir: null,
    fingerprint: (value) => String(value.length),
    storage: {
      async getItem(key) {
        return storage.get(key) ?? null;
      },
      async setItem(key, value) {
        storage.set(key, value);
      },
      async removeItem(key) {
        storage.delete(key);
      },
    },
  };
  const disk = stub as Desktop;
  const session = createSession(disk);
  await session.load();
  const catalog = createCatalog(session, disk, {
    async runLocal() {
      throw Error("禁止请求");
    },
  });
  const entry = session.data().trash[0];
  const before = session.repo.current();
  expect(catalog.sharedArchive(entry)).toBe(true);
  expect(catalog.purgeBook(entry)).toBe(false);
  expect(session.repo.current()).toBe(before);
  catalog.recycleBook(session.b());
  expect(session.untouched()).toBe(true);
  const version = session.repo.current();
  for (const row of session.data().trash) {
    expect(catalog.sharedArchive(row)).toBe(true);
    expect(catalog.purgeBook(row)).toBe(false);
  }
  expect(session.repo.current()).toBe(version);
  expect(session.data().trash.length).toBe(2);
  const second = session.data().trash[0];
  session.edit(() => {
    second.book.archive!.batch = "独立批次";
  });
  expect(catalog.sharedArchive(entry)).toBe(false);
  expect(catalog.purgeBook(entry)).toBe(true);
  expect(session.data().trash.length).toBe(1);
  expect(session.data().trash[0].book.name).toBe("海录");
  await session.repo.drain();
});
