import { mainWindow } from "../platform/panes";
import { networkServices } from "../services/network";
import { mount } from "nsh";
import { Application, Window } from "nsh/desktop";
import { desktop } from "../platform/desktop";
import { createSound } from "../platform/sound";
import { createApplication } from "../state/application";
import { Workspace } from "../workspace/Workspace";

export function start(
  pi?: import("../core/pi").PiPort,
  layout: "portable" | "desktop" = "portable",
) {
  function App() {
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
