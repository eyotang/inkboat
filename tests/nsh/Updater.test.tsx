import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { bundledVersion } from "../../src/core/release";
async function start(extra: Record<string, string> = {}) {
  const raw = JSON.stringify(initial());
  const a = await open("./UpdaterProbe.tsx", {
    platform: extra.routeDelay ? "linux" : "macos",
    width: 1200,
    height: 800,
    clock: { time: 1800000000000 },
    storage: {
      "library.v1": "@file",
      "library.v1.backup": "@file",
      "qa/inkboat-library.json": raw,
      "qa/inkboat-recovery.json": raw,
      ...extra,
    },
  });
  if (!extra.slowStartup) await a.waitFor("已保存");
  return a;
}
test("窗口就绪三秒后静默下载，侧栏标记，确认后才备份并安装", async () => {
  const a = await start();
  await a.clock!.fastForward(2500);
  expect(a.storage().operation).toBe(undefined);
  await a.clock!.fastForward(700);
  await a.waitFor("id:update-badge");
  await a.waitUntil(() => a.storage().operation === "download");
  expect(a.shows("更新包已验证，请在「检查更新」中确认安装")).toBe(false);
  await a.press("检查更新");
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
test("关闭后台检查，签名失败时不能安装", async () => {
  const a = await start({ bad: "1", "update.automatic": "0" });
  await a.clock!.fastForward(9000);
  expect(a.storage().operation).toBe(undefined);
  await a.press("检查更新");
  await a.press("检查砚舟版本");
  await a.waitFor("下载更新");
  expect(a.storage().checkedVersion).toBe(bundledVersion);
  await a.press("下载更新");
  await a.waitFor("签名校验失败");
  expect(a.shows("安装并重启")).toBe(false);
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

const hour = 3600000;
const now = 1800000000000;
test("仅提醒不自动下载，重启延续检查周期，休眠和激活不会重复检查", async () => {
  const a = await start({ "update.automatic": "notify" });
  await a.clock!.fastForward(4000);
  await a.waitFor("id:update-badge");
  expect(a.storage().operation).toBe("check");
  const b = await start({
    "update.automatic": "notify",
    "update.schedule": JSON.stringify({
      last: now - 23 * hour,
      lastProbe: now,
    }),
    "update.offer": a.storage()["update.offer"],
  });
  await b.clock!.fastForward(4000);
  await b.waitFor("id:update-badge");
  await b.wake();
  expect(b.storage().checks).toBe(undefined);
  b.clock!.setSystemTime(now + hour + 1000);
  await b.wake();
  await b.waitUntil(() => b.storage().checks === "1");
  await b.setLifecycle("inactive");
  await b.setLifecycle("active");
  expect(b.storage().checks).toBe("1");
  b.clock!.setSystemTime(now + 26 * hour);
  await b.setLifecycle("inactive");
  await b.setLifecycle("active");
  await b.waitUntil(() => b.storage().checks === "2");
});
test("无新版时满一天再查，手动检查无需等待", async () => {
  const a = await start({ target: bundledVersion });
  await a.clock!.fastForward(4000);
  expect(a.storage().checks).toBe("1");
  await a.clock!.fastForward(23 * hour);
  expect(a.storage().checks).toBe("1");
  await a.clock!.fastForward(hour + 1000);
  expect(a.storage().checks).toBe("2");
  await a.press("检查更新");
  await a.press("检查砚舟版本");
  await a.waitFor("砚舟已是最新");
  expect(a.storage().checks).toBe("3");
});
test("离线重试按一、二、四、六小时退避，后台不弹错误", async () => {
  const a = await start({ offline: "1" });
  await a.clock!.fastForward(4000);
  let checks = 1;
  for (const delay of [1, 2, 4, 6, 6]) {
    await a.clock!.fastForward(delay * hour - 5000);
    await a.wake();
    expect(a.storage().checks).toBe(String(checks));
    await a.clock!.fastForward(6000);
    expect(a.storage().checks).toBe(String(++checks));
    expect(a.shows("无法连接更新服务")).toBe(false);
  }
});
test("半小时轮询定向提醒，五分钟内去重，命中只提前检查一次", async () => {
  const a = await start({
    target: bundledVersion,
    reminder: JSON.stringify({
      version: "99.0.0",
      nudge: { id: "urgent", maxVersion: bundledVersion },
    }),
  });
  await a.clock!.fastForward(4000);
  await a.clock!.fastForward(hour / 2 + 1);
  await a.waitUntil(() => a.storage().checks === "2");
  await a.wake();
  expect(a.storage().polls).toBe("1");
  await a.clock!.fastForward(301000);
  await a.wake();
  expect(a.storage().polls).toBe("2");
  expect(a.storage().checks).toBe("2");
  await a.press("检查更新");
  await a.press("手动检查");
  await a.clock!.fastForward(25 * hour);
  expect(a.storage()["update.automatic"]).toBe("off");
  expect(a.storage().polls).toBe("2");
  expect(a.storage().checks).toBe("2");
});
test("手动检查卡住 45 秒释放，迟到结果不启动下载", async () => {
  const a = await start({ stall: "1" });
  await a.press("检查更新");
  await a.press("检查砚舟版本");
  await a.clock!.fastForward(45100);
  await a.waitFor("检查更新超时，请稍后重试");
  await a.clock!.fastForward(16000);
  expect(a.shows("下载更新")).toBe(false);
  expect(a.storage().checks).toBe("1");
});
test("书库启动缓慢时十五秒兜底，加载完成后不重复下载", async () => {
  const a = await start({ slowStartup: "1" });
  await a.clock!.fastForward(14000);
  expect(a.storage().operation).toBe(undefined);
  await a.clock!.fastForward(1500);
  await a.waitUntil(() => a.storage().operation === "download");
  await a.clock!.fastForward(10000);
  expect(a.storage().checks).toBe("1");
  expect(a.storage().installed).toBe(undefined);
});
test("取消后台下载后定向提醒不重启同一版本的下载", async () => {
  const a = await start({
    delay: "1",
    reminder: JSON.stringify({
      version: "99.0.0",
      nudge: { id: "fix", maxVersion: bundledVersion },
    }),
  });
  await a.clock!.fastForward(4000);
  await a.press("检查更新");
  await a.waitFor("正在下载 56%");
  await a.press("取消下载");
  await a.clock!.fastForward(hour);
  await a.waitFor("下载更新");
  expect(a.storage().checks).toBe("1");
  expect(a.storage().polls).toBe("1");
  expect(a.shows("安装并重启")).toBe(false);
});

test("断网跳过检查，恢复稳定 30 秒后补查，期间唤醒不抢跑", async () => {
  const a = await start({ target: bundledVersion });
  await a.setNetworkState({ kind: "none" });
  await a.clock!.fastForward(hour);
  expect(a.storage().checks).toBe(undefined);
  expect(a.storage().polls).toBe(undefined);
  await a.setNetworkState({ kind: "wifi" });
  await a.clock!.fastForward(20000);
  await a.wake();
  await a.setNetworkState({ kind: "none" });
  await a.clock!.fastForward(20000);
  expect(a.storage().checks).toBe(undefined);
  await a.setNetworkState({ kind: "wired" });
  await a.clock!.fastForward(29000);
  expect(a.storage().checks).toBe(undefined);
  await a.clock!.fastForward(1100);
  expect(a.storage().checks).toBe("1");
  expect(a.shows("砚舟已是最新")).toBe(false);
  await a.setNetworkState({ kind: "none" });
  await a.setNetworkState({ kind: "wifi" });
  await a.clock!.fastForward(31000);
  expect(a.storage().checks).toBe("1");
});
test("失败退避时重连提前补查，五分钟内网络抖动不再触发", async () => {
  const a = await start({ offline: "1" });
  await a.clock!.fastForward(4000);
  async function reconnect() {
    await a.setNetworkState({ kind: "none" });
    await a.setNetworkState({ kind: "wifi" });
    await a.clock!.fastForward(31000);
  }
  await reconnect();
  expect(a.storage().checks).toBe("2");
  await reconnect();
  expect(a.storage().checks).toBe("2");
  await a.clock!.fastForward(300000);
  await reconnect();
  expect(a.storage().checks).toBe("3");
});
test("仅手动检查时离线立即提示，联网后不自动补查", async () => {
  const a = await start({ "update.automatic": "off" });
  await a.setNetworkState({ kind: "none" });
  await a.press("检查更新");
  await a.press("检查砚舟版本");
  await a.waitFor("当前离线，请联网后重试");
  await a.setNetworkState({ kind: "wifi" });
  await a.clock!.fastForward(2 * hour);
  expect(a.storage().checks).toBe(undefined);
  expect(a.storage().polls).toBe(undefined);
  await a.press("检查砚舟版本");
  await a.waitFor("下载更新");
});

test("Linux 网络类型未知时根据本机路由恢复补查，无路由不发请求", async () => {
  const a = await start({ routeDelay: "9000", target: bundledVersion });
  await a.clock!.fastForward(4000);
  expect(a.storage().checks).toBe(undefined);
  await a.clock!.fastForward(6000);
  await a.clock!.fastForward(5000);
  await a.clock!.fastForward(29000);
  expect(a.storage().checks).toBe(undefined);
  await a.clock!.fastForward(1100);
  expect(a.storage().checks).toBe("1");
});
