import { recoverSpeech } from "../platform/speech";
import { mainWindow } from "../platform/panes";
import { networkServices } from "../services/network";
import { mount, untracked } from "nsh";
import { Application, Window } from "nsh/desktop";
import { desktop } from "../platform/desktop";
import { createSound } from "../platform/sound";
import { createApplication } from "../state/application";
import { Workspace } from "../workspace/Workspace";
export function start(
  pi?: import("../core/pi").PiPort,
  layout: "portable" | "desktop" = "portable",
) {
  recoverSpeech();
  function App() {
    // Window inserts this function reactively. Startup reads must not
    // recreate the session. Nested effects keep their own subscriptions.
    return untracked(initialize);
  }
  function initialize() {
    const app = createApplication(
      { ...desktop, pi, restart: () => Application.restart() },
      { sound: createSound(), ...networkServices() },
      layout,
    );
    desktop.onClosing(app.closing.request);
    void app.session.load();
    return <Workspace app={app} />;
  }
  mount(() => (
    <Window id="main" {...mainWindow(layout)}>
      {App}
    </Window>
  ));
}
