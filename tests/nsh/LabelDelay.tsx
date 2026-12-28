// Isolated NSH storage only. Hold the first library write, then persist normally.
import { desktop } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";
const storage = desktop.storage;
let failed = false;
desktop.storage = {
  getItem: key => storage.getItem(key),
  removeItem: key => storage.removeItem(key),
  async setItem(key, value) {
    if (!failed && key === "library.v1") {
      failed = true;
      await new Promise(resolve => setTimeout(resolve, 500));
      // delayed success
    }
    return storage.setItem(key, value);
  },
};
start();
