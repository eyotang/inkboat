import { desktop } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";
import { checkAudio } from "../../src/core/sparkAudio";

// Model the observed silent decoder. The UI, saved files and clock are real
// NSH test services. Use exactly the same harness on the old and new builds.
let sequence = 0;
desktop.voiceCheck = async (format) => {
  const mode = await desktop.storage.getItem("scenario");
  if (mode === "probe") return new Promise(() => {});
  return checkAudio(format, async () => false);
};
desktop.playSpeech = (_audio, _rate, _volume, progress) => {
  let complete!: (ok: boolean) => void;
  const done = new Promise<boolean>((resolve) => {
    complete = resolve;
  });
  const n = ++sequence;
  let timer: ReturnType<typeof setInterval> | undefined;
  let elapsed = 0;
  let stopped = false, failure = 0;
  void desktop.storage.getItem("scenario").then((mode) => {
    if (stopped) return;
    if (mode === "sink") {
      failure = 3;
      complete(false);
      return;
    }
    timer = setInterval(() => {
      elapsed++;
      progress?.(mode === "long" || (mode === "retry" && n > 1) ? elapsed : 0);
      if (
        elapsed === (mode === "long" ? 205 : mode === "retry" && n > 1 ? 2 : 60)
      ) {
        clearInterval(timer);
        complete(mode === "long" || (mode === "retry" && n > 1));
      }
    }, 1000);
  });
  return {
    done,
    failure: () => failure,
    stop() {
      stopped = true;
      clearInterval(timer);
      complete(false);
    },
  };
};
start();
