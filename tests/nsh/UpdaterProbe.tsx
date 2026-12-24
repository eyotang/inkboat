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
        async begin(token, _current, expected) {
          step = 0;
          download = !!expected;
          await storage.setItem("operation", download ? "download" : "check");
          await storage.setItem("authorized", token ? "1" : "0");
          return ++id;
        },
        async receive() {
          if (!download)
            return JSON.stringify({
              version: "99.0.0",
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
    { sound: createSound(), ...networkServices() },
    "desktop",
  );
  void app.session.load();
  return <Workspace app={app} />;
}
mount(() => <Window id="main">{App}</Window>);
