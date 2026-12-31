// In-memory file ports, synthetic frames, no device or host player.
import { desktop as disk } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";
import { mediaURL, parseMedia } from "../../src/core/sparkMedia";
disk.dataDir = "qa";
disk.writeSpark = undefined;
disk.atomic = async (key, data) => {
  if (key === await disk.storage.getItem("refuse")) throw Error("synthetic");
  await disk.storage.setItem(key, typeof data === "string" ? data : mediaURL("语音", data));
};
disk.readText = async key => (await disk.storage.getItem(key))!;
disk.readBytes = async key => parseMedia(await disk.readText(key)).bytes;
let ended = false, opened = 0, plays = 0;
disk.microphone = {
  begin() {
    void disk.storage.setItem("micCount", String(++opened));
    ended = false;
    return opened;
  },
  read() {
    if (ended) return new Uint8Array([1]);
    const frame = new Uint8Array(1281);
    for (let i = 1; i < frame.length; i += 4) frame[i + 1] = 7;
    return frame;
  },
  stop() { ended = true; },
  cancel() { return 1; },
};
disk.playSpeech = (audio, _rate, _volume, progress) => {
  void disk.storage.setItem("played", disk.fingerprintBytes(audio.bytes));
  void disk.storage.setItem("playCount", String(++plays));
  let freed = false, complete: (ok: boolean) => void;
  const done = new Promise<boolean>(resolve => { complete = resolve; });
  setTimeout(() => progress?.(.1), 5);
  return {
    done,
    stop() {
      void disk.storage.getItem("mode").then(mode => {
        if (mode === "park") return;
        setTimeout(() => {
          freed = true;
          void disk.storage.setItem("late", "1");
          complete(true);
        }, mode === "late" ? 3850 : 25);
      });
    },
    released: () => freed,
  };
};
start();
