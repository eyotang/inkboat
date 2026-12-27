import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "../../src/platform/desktop";
import { createSound } from "../../src/platform/sound";
import { networkServices } from "../../src/services/network";
import { createApplication } from "../../src/state/application";
import { Workspace } from "../../src/workspace/Workspace";
function App() {
  const storage = desktop.storage;
  let download = false,
    step = 0,
    id = 0;
  let routeAvailable = true;
  void storage.getItem("routeDelay").then((delay) => {
    if (delay) {
      routeAvailable = false;
      setTimeout(() => {
        routeAvailable = true;
      }, Number(delay));
    }
  });
  const app = createApplication(
    {
      ...desktop,
      storage,
      credentials: storage,
      dataDir: "qa",
      readText: async (path) => (await storage.getItem(path))!,
      atomic: async (path, data) => {
        if (
          path.includes("before-restore-") &&
          (await storage.getItem("noBackup"))
        )
          throw Error("模拟备份失败");
        await storage.setItem(path, data as string);
      },
      async flushConfig() {
        await storage.setItem("configFlushed", "1");
      },
      updater: {
        route: () => routeAvailable,
        async begin(_current, expected) {
          if (!expected)
            await storage.setItem(
              "checks",
              String(Number(await storage.getItem("checks")) + 1),
            );
          step = 0;
          download = !!expected;
          await storage.setItem("operation", download ? "download" : "check");
          await storage.setItem("checkedVersion", _current);
          return ++id;
        },
        async receive() {
          if (!download && (await storage.getItem("stall")))
            await new Promise((resolve) => setTimeout(resolve, 60000));
          if (!download && (await storage.getItem("offline")))
            return JSON.stringify({ error: "无法连接更新服务" });
          if (!download)
            return JSON.stringify({
              version: (await storage.getItem("target")) || "99.0.0",
              notes: "合成更新",
              size: 1048576,
            });
          if (await storage.getItem("bad"))
            return JSON.stringify({ error: "签名校验失败" });
          if (step++ === 0) return JSON.stringify({ percent: 56 });
          if (await storage.getItem("delay"))
            await new Promise((resolve) => setTimeout(resolve, 5000));
          return JSON.stringify({ ready: true });
        },
        stop() {},
        install() {
          void storage.setItem("installed", "1");
        },
        quit() {
          void storage.setItem("quit", "1");
        },
      },
    },
    {
      sound: createSound(),
      ...networkServices(),
      async release() {
        await storage.setItem(
          "polls",
          String(Number(await storage.getItem("polls")) + 1),
        );
        return (await storage.getItem("reminder")) || "{}";
      },
    },
    "desktop",
  );
  void storage.getItem("slowStartup").then((slow) => {
    if (slow) setTimeout(() => void app.session.load(), 20000);
    else void app.session.load();
  });
  return <Workspace app={app} />;
}
mount(() => <Window id="main">{App}</Window>);
