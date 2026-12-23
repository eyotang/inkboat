import { bundledVersion } from "../../src/core/release";
import { open, test, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
const opts = { width: 756, height: 475, platform: "macos" as const };
test("离线更新仅比较本地清单", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "检查更新");
  await a.keyboard.press("enter");
  await a.waitFor(`当前版本 ${bundledVersion} · 离线检查更新`);
  for (const [v, label] of [
    [bundledVersion, "与本机版本相同"],
    ["1.0.0", "清单版本较旧"],
    [bundledVersion + "-alpha", "清单版本较旧"],
    ["1.10.0", "清单版本较新"],
    ["01.0.0", "清单无效"],
  ]) {
    await a.clear("id:releaseJson");
    await a.paste("id:releaseJson", {
      text: JSON.stringify({
        version: v,
        rawJson: { notes: "合成说明", pub_date: "2025-01-01" },
      }),
    });
    await a.press("比较版本");
    const row = a.texts().find((t) => t.includes(label));
    console.log(row);
    expect(!!row).toBe(true);
    if (label !== "清单无效") expect(row!.includes("合成说明")).toBe(true);
  }
  expect(a.requests().length).toBe(0);
});
test("微信预演同名书隔离、重置、筛选和清空", async () => {
  const lib = initial();
  lib.books.push(book(2));
  lib.books[1].localBookId = 2;
  lib.lastBookId = 2;
  for (const b of lib.books) b.name = "海峡";
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("微信机器人");
  async function run(text: string) {
    await a.type("id:botCommand", text);
    await a.press("本地预演");
  }
  await run("／作品");
  expect(
    a.texts().some((s) => s.includes("海峡 #1") && s.includes("海峡 #2")),
  ).toBe(true);
  await run("/作品 2");
  await a.waitFor("预演作品 · 海峡 #2");
  await run("/状态");
  await a.waitFor("离线 · 海峡 #2 · 1 章");
  await run("/新对话");
  await run("确认");
  await a.waitFor("对话 2 · 确认");
  await a.waitFor("无待确认操作，未改动作品");
  await run("合成不记录");
  expect(a.texts().some((t) => t.includes("合成不记录"))).toBe(false);
  await a.type("id:botQuery", "确认");
  expect(a.shows("预演作品 · 海峡 #2")).toBe(false);
  await a.press("清空预演记录");
  await a.press("取消清空");
  expect(a.shows("对话 2 · 确认")).toBe(true);
  await a.press("清空预演记录");
  await a.press("确认清空预演记录");
  expect(a.shows("对话 2 · 确认")).toBe(false);
  expect(a.requests().length).toBe(0);
  expect(a.storage()["library.v1"]).toBe(raw);
  expect(a.storage()["library.v1.backup"]).toBe(raw);
});

test("更新说明按砚舟比较，忽略清单中的下载地址，不自动联网", async () => {
  const endpoint =
    "GET https://api.github.com/repos/eyotang/inkboat/releases/latest";
  let n = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    width: 1216,
    height: 780,
    network: {
      [endpoint]: () => ({
        body:
          ++n === 1
            ? {
                tag_name: "2.1.4",
                body: "合成发布说明",
                url: "https://invalid.example/download",
              }
            : { tag_name: "v" + bundledVersion },
      }),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("检查更新");
  expect(a.requests().length).toBe(0);
  await a.press("检查砚舟版本");
  await a.waitFor("发现砚舟新版本 2.1.4");
  await a.waitFor("合成发布说明");
  await a.press("检查砚舟版本");
  await a.waitFor("砚舟已是最新");
  expect(a.requests().length).toBe(2);
  expect(a.openedUrls().length).toBe(0);
  await a.press("查看砚舟发布页");
  expect(a.openedUrls().join("")).toBe("https://github.com/eyotang/inkboat/releases");
});
