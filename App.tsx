import { localModels } from "./src/services/models";
import { generateCover } from "./src/services/cover";
import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "./src/platform/desktop";
import { createSound } from "./src/platform/sound";
import { qimao } from "./src/services/online";
import { streamLocal } from "./src/services/stream";
import { runLocal } from "./src/services/workflow";
import { toolChat } from "./src/services/toolChat";
import { createApplication } from "./src/state/application";
import { Workspace } from "./src/workspace/Workspace";

function App() {
  const app = createApplication(desktop, {
    sound: createSound(),
    models: localModels,
    cover: generateCover,
    qimao,
    runLocal,
    toolChat,
    streamLocal,
  });
  desktop.onClosing(app.closing.request);
  void app.session.load();
  return <Workspace app={app} />;
}
mount(() => <Window id="main" defaultSize={{width:1216,height:780}}>{App}</Window>);
