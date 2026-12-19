import { mount } from "nsh";
import { Window, Application } from "nsh/desktop";
import { writeFile } from "fs/promises";
import { desktop } from "../src/platform/desktop";
import { createSound } from "../src/platform/sound";
import { qimao } from "../src/services/online";
import { streamLocal } from "../src/services/stream";
import { runLocal } from "../src/services/workflow";
import { createApplication } from "../src/state/application";
import { Workspace } from "../src/workspace/Workspace";
import { chapter, write, decode } from "../src/core/library";
import { readTransfer, compatible } from "../src/exchange/legacy";
function App() {
  const Storage = {
    getItem: (k: string) => desktop.storage.getItem(k),
    setItem: (k: string, v: string) => desktop.storage.setItem(k, v),
    removeItem: (k: string) => desktop.storage.removeItem(k),
  };
  const disk = {
    ...desktop,
    storage: Storage,
    reveal: async (path: string) =>
      console.log("CSV SAVED", "EXPORT PATH", path),
  };
  const mainPath = disk.dataDir + "/inkboat-library.json",
    backupPath = disk.dataDir + "/inkboat-recovery.json",
    zipJournal = "zip.restore.pending",
    readFile = disk.readText;
  /* SETUP */
  const app = createApplication(disk, {
    runLocal,
    streamLocal,
    qimao,
    sound: createSound(),
  });
  const { b, c, data, ready, status, edit, repo } = app.session;
  const { readCopy } = repo;
  const { enter, typesetting, buffer, message } = app.navigation;
  const {
    pickLibrary,
    append,
    stageZip,
    restoreZip,
    saveZip,
    stagePrevious,
    zipMessage,
  } = app.exchange;
  const { grid, backupStatus, loadSlot, slotInput, timedPath, prefs } =
    app.backups;
  const { loadRanks, currentRows, rankTitle, exportRanks, ranks } = app.charts;
  const { model, idea, generate, review, adopt, acceptText } = app.assistant;
  app.session.load().then(async () => {
    /* PROBE */
  });
  return <Workspace app={app} />;
}
mount(() => <Window id="main">{App}</Window>);
