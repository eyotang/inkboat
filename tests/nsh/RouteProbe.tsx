// Model only native poll/route observations. No audio backend or file system.
import { desktop } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";
let mode = "", tick = 0, generation = 0;
void desktop.storage.getItem("scenario").then(value => { mode = value ?? ""; });
desktop.memorySpeech = {
  begin() { tick = 0; return ++generation; },
  silentRoute(token) {
    if (token !== generation || tick < 5) return false;
    if (mode === "unknown") throw Error();
    return mode === "park" || (mode === "move" && tick < 23);
  },
  poll(token, stop) {
    if (token !== generation) return -5;
    if (stop) return -2;
    tick++;
    if (mode === "end" && tick >= 23) return -1;
    return mode === "park" ? 40 : tick * 40;
  },
  failure(token) { return token === generation && mode === "removed" && tick >= 5 ? 14 : 0; },
};
start();
