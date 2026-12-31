// Test-only desktop ports. No native microphone, permission or speaker API.
import { desktop } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";

let active = 0, serial = 0, count = 0, stopping = false, scenario = "";
let log = "", releaseAt = 0;
void desktop.storage.getItem("scenario").then(mode => { scenario = mode ?? ""; });
function trace(name: string, id: number) {
  log += name + id + " ";
  void desktop.storage.setItem("trace", log);
}
desktop.microphone = {
  begin() {
    if (active) throw Error("double open");
    count = 0;
    stopping = false;
    releaseAt = 0;
    active = ++serial;
    trace("begin", active);
    return active;
  },
  read(id) {
    if (id !== active) throw Error("stale");
    if (scenario === "waiting") return new Uint8Array([0]);
    if (scenario === "denied") return new Uint8Array([2]);
    if (scenario === "missing") return new Uint8Array([3]);
    if (scenario === "lost" && count > 4) return new Uint8Array([4]);
    if (stopping) {
      if (scenario === "refuse" && id === 2) return new Uint8Array([5]);
      return new Uint8Array([Date.now() < releaseAt ? 0 : 1]);
    }
    const packet = new Uint8Array(1281);
    const view = new DataView(packet.buffer);
    // At 40 ms per packet: silence, soft, loud, silence.
    const n = scenario === "permuted" ? (count * 13) % 34 : count;
    const amplitude = n < 5 ? 0 : n < 10 ? 2048 : n < 16 ? 28000 : 0;
    if (scenario === "permuted" || scenario === "ordered")
      void desktop.storage.setItem("frame", (count + 1) + "/" + amplitude);
    for (let i = 0; i < 640; i++)
      view.setInt16(1 + 2 * i, Math.round(amplitude * Math.sin(i * Math.PI / 16)), true);
    count++;
    return packet;
  },
  stop(id) {
    if (id !== active) throw Error("stale");
    stopping = true;
    if (scenario === "delayed") releaseAt = Date.now() + 320;
    if (scenario === "late") releaseAt = Date.now() + 4100;
    trace("stop", id);
  },
  cancel(id) {
    if (id !== active) throw Error("stale");
    if (scenario === "refuse" && id === 2) return 5;
    if (!stopping && scenario === "delayed") {
      if (!releaseAt) releaseAt = Date.now() + 320;
      if (Date.now() < releaseAt) return 0;
    }
    active = 0;
    trace("release", id);
    return 1;
  },
};
desktop.playSpeech = audio => {
  void desktop.storage.setItem("played", desktop.fingerprintBytes(audio.bytes));
  return { done: Promise.resolve(true), stop() {} };
};
start();
