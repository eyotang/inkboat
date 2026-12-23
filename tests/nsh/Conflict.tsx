import { localModels } from "../../src/services/models";
import { generateCover } from "../../src/services/cover";
import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "../../src/platform/desktop";
import { createSound } from "../../src/platform/sound";
import { qimao } from "../../src/services/online";
import { streamLocal } from "../../src/services/stream";
import { runLocal } from "../../src/services/workflow";
import { createApplication } from "../../src/state/application";
import { Workspace } from "../../src/workspace/Workspace";

function App() {
  const app = createApplication(
    {
      ...desktop,
      dataDir: "qa",
      fingerprint: (s) => s,
      readText: async (path) => (await desktop.storage.getItem(path))!,
      atomic: async (path, raw) => {
        if (path === (await desktop.storage.getItem("inject"))) {
          await new Promise((r) => setTimeout(r, 400));
          throw Error("synthetic persistent failure");
        }
        await desktop.storage.setItem(path, raw as string);
      },
    },
    {
      sound: createSound(),
      models: localModels,
      cover: generateCover,
      qimao,
      runLocal,
      streamLocal,
    },
  );
  desktop.onClosing(app.closing.request);
  void app.session.load();
  return <Workspace app={app} />;
}
mount(() => <Window id="main">{App}</Window>);
