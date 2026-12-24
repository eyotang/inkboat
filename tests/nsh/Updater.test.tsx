import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { bundledVersion } from "../../src/core/release";
async function start(extra: Record<string, string> = {}) {
  const raw = JSON.stringify(initial());
  const a = await open("./UpdaterProbe.tsx", {
    platform: "macos",
    width: 1200,
    height: 800,
    clock: {},
    storage: {
      "library.v1": "@file",
      "library.v1.backup": "@file",
      "qa/inkboat-library.json": raw,
      "qa/inkboat-recovery.json": raw,
      ...extra,
    },
  });
  await a.waitFor("已保存");
  return a;
}
test("启动八秒后仅查版本，下载后仍需用户确认安装，退出前备份书库并刷新配置", async () => {
  const a = await start();
  await a.clock!.fastForward(7500);
  expect(a.storage().operation).toBe(undefined);
  await a.clock!.fastForward(600);
  await a.waitFor("发现砚舟新版本 99.0.0，可在「检查更新」中下载");
  expect(a.storage().operation).toBe("check");
  await a.press("检查更新");
  await a.press("下载更新");
  await a.waitFor("安装并重启");
  expect(a.storage().installed).toBe(undefined);
  await a.press("安装并重启");
  await a.waitUntil(() => a.storage().quit === "1");
  expect(a.storage().installed).toBe("1");
  expect(a.storage().configFlushed).toBe("1");
  expect(
    Object.keys(a.storage()).some((k) => k.includes("before-restore-")),
  ).toBe(true);
  expect(JSON.parse(a.storage()["update.pending"]).version).toBe("99.0.0");
});
test("备份失败不退出，丢弃下载后仍可重新检查", async () => {
  const a = await start({ noBackup: "1" });
  await a.press("检查更新");
  await a.press("检查砚舟版本");
  await a.waitFor("下载更新");
  await a.press("下载更新");
  await a.waitFor("安装并重启");
  await a.press("安装并重启");
  await a.waitFor("放弃安装");
  expect(a.storage().installed).toBe(undefined);
  expect(a.storage().quit).toBe(undefined);
  expect(a.storage()["update.pending"]).toBe(undefined);
  await a.press("放弃安装");
  await a.waitFor("检查砚舟版本");
});
test("关闭启动检查，保存私库授权，签名失败时不能安装", async () => {
  const a = await start({ bad: "1", "update.automatic": "0" });
  await a.clock!.fastForward(9000);
  expect(a.storage().operation).toBe(undefined);
  await a.press("检查更新");
  await a.type("id:updateToken", "fixture_test_only_123456789");
  await a.press("保存授权");
  await a.waitFor("移除更新授权");
  await a.press("检查砚舟版本");
  await a.waitFor("下载更新");
  expect(a.storage().authorized).toBe("1");
  await a.press("下载更新");
  await a.waitFor("签名校验失败");
  expect(a.shows("安装并重启")).toBe(false);
  await a.press("移除更新授权");
  await a.waitFor("保存授权");
  expect(a.storage()["github.release.read"]).toBe(undefined);
});
test("取消下载后忽略迟到的安装就绪消息", async () => {
  const a = await start({ delay: "1" });
  await a.press("检查更新");
  await a.press("检查砚舟版本");
  await a.waitFor("下载更新");
  await a.press("下载更新");
  await a.waitFor("正在下载 56%");
  await a.press("取消下载");
  await a.clock!.fastForward(5500);
  await a.waitFor("下载更新");
  expect(a.shows("安装并重启")).toBe(false);
  expect(a.storage().installed).toBe(undefined);
});
test("重启后只在目标版本展示更新说明", async () => {
  const a = await start({
    "update.pending": JSON.stringify({
      version: bundledVersion,
      notes: "新版本说明",
    }),
  });
  await a.press("检查更新");
  await a.waitFor("新版本说明");
  expect(a.storage()["update.pending"]).toBe(undefined);
});
