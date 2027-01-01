import { recoverSpeech } from "../platform/speech";
import { mainWindow } from "../platform/panes";
import { networkServices } from "../services/network";
import { cleanup, mount, untracked } from "nsh";
import { Application, Window } from "nsh/desktop";
import { desktop } from "../platform/desktop";
import { createSound } from "../platform/sound";
import { createApplication } from "../state/application";
import { Workspace } from "../workspace/Workspace";
export function start(
  pi?: import("../core/pi").PiPort,
  layout: "portable" | "desktop" = "portable",
) {
  // Startup reads must not recreate the window's session.
  const App = () => untracked(initialize);
  function initialize() {
    const app = createApplication(
      { ...desktop, pi, restart: () => Application.restart() },
      { sound: createSound(), ...networkServices() },
      layout,
    );
    void recoverSpeech(text => app.toast.show("legacyAudio", text, "warning"));
    desktop.onClosing(app.closing.request);
    cleanup(app.sparks.media.stop);
    cleanup(app.sparks.media.recording.cancel);
    void app.session.load();
    return <Workspace app={app} />;
  }
  mount(() => <Window id="main" {...mainWindow(layout)}>{App}</Window>);
}
