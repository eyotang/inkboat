import { fanqie } from "../../src/services/fanqie";
import { qidian } from "../../src/services/qidian";
import { localModels } from "../../src/services/models";
import { generateCover } from "../../src/services/cover";
import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "../../src/platform/desktop";
import { createSound } from "../../src/platform/sound";
import { qimao } from "../../src/services/online";
import { streamLocal } from "../../src/services/stream";
import { runLocal } from "../../src/services/workflow";
import { toolChat } from "../../src/services/toolChat";
import { createApplication } from "../../src/state/application";
import { Workspace } from "../../src/workspace/Workspace";

function App() {
  const app = createApplication(
    {
      ...desktop,
      dataDir: "qa",
      rankFiles: async () =>
        (await desktop.storage.keys!())
          .filter((k) => k.startsWith("qa/rank-"))
          .map((k) => ({ name: k.slice(3), size: 1, time: 1 })),
      reveal: async () => {},
      fingerprint: (s) => s,
      readText: async (path) => (await desktop.storage.getItem(path))!,
      atomic: async (path, raw) => {
        if (path.endsWith(".csv"))
          await desktop.storage.setItem("csv", raw as string);
        await desktop.storage.setItem(path, raw as string);
      },
    },
    {
      sound: createSound(),
      models: localModels,
      cover: generateCover,
      qimao,
      fanqie,
      qidian,
      toolChat,
      runLocal,
      streamLocal,
    },
  );
  desktop.onClosing(app.closing.request);
  void app.session.load();
  return <Workspace app={app} />;
}
mount(() => <Window id="main">{App}</Window>);
