import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { mainWindow } from "../src/platform/panes";
import { createApplication } from "../src/state/application";
import { Workspace } from "../src/workspace/Workspace";
function App() {
  const app = createApplication(
    {
      ...desktop,
      dataDir: null,
      // Headless NSH has no decoder. Only the 1x1 PNG used in this test
      // succeeds here. Native tests use the real platform's imageSize.
      async imageSize(source) {
        if (
          source !==
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        )
          throw Error("Invalid sample");
        return { width: 1, height: 1 };
      },
    },
    {
      qimao: async () => [],
      sound: { play() {}, async set() {} },
      async runLocal() {
        throw Error("Unexpected service call");
      },
      async streamLocal() {
        throw Error("Unexpected model service call");
      },
    },
  );
  desktop.onClosing(app.closing.request);
  void app.session.load();
  return <Workspace app={app} />;
}
mount(() => (
  <Window id="main" {...mainWindow("portable")}>
    {App}
  </Window>
));
