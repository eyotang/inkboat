// Model an incidental startup dependency without assuming the host's signal.
import { signal } from "nsh";
import { desktop } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";
const change = signal(0);
const windowPort = desktop.window;
const pick = desktop.pick;
desktop.window = () => {
  change();
  return windowPort();
};
desktop.pick = async limit => {
  change.update(n => n + 1);
  try {
    return await pick(limit);
  } finally {
    change.update(n => n + 1);
  }
};
start(undefined, "desktop");
