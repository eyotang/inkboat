import { AudioPlayer } from "nsh";
import process from "process";
import { mkdir, writeFile, unlink } from "fs/promises";
import { maxSpeechBytes, type SpeechAudio } from "../core/speech";
import { localSpeech } from "../core/reading";

export function speak(
  text: string,
  voice: string,
  rate: number,
  pitch = 1,
  volume = 1,
) {
  const phrase = localSpeech(text, voice, rate, pitch, volume);
  const child = process.spawn(
    "/usr/bin/say",
    ["-v", voice, "-r", String(rate), "-f", "-"],
    { stdin: "pipe", timeoutMs: 180000 },
  );
  const done = new Promise<boolean>((resolve) => {
    child.on("exit", (e) => {
      resolve(e.code === 0);
      child.dispose();
    });
  });
  try {
    child.write(phrase + "\n");
    child.end();
  } catch {
    child.kill();
    throw Error("无法朗读");
  }
  return { done, stop: () => child.kill() };
}

// AudioPlayer requires a file URL. Keep the authenticated response and the
// remote URL out of the player. Release the temporary clip on every exit.
export function playSpeech(audio: SpeechAudio, rate: number, volume: number) {
  let stopped = false;
  let finish = (ok: boolean) => {};
  const done = (async () => {
    const base = process.dataDir;
    if (
      !base ||
      !["mp3", "wav"].includes(audio.format) ||
      !audio.bytes.length ||
      audio.bytes.length > maxSpeechBytes
    )
      return false;
    const path = base + "/speech-" + crypto.randomUUID() + "." + audio.format;
    let player: AudioPlayer | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await mkdir(base, { recursive: true });
      if (stopped) return false;
      await writeFile(path, audio.bytes);
      if (stopped) return false;
      player = new AudioPlayer(
        "file://" + path.split("/").map(encodeURIComponent).join("/"),
        { rate, volume },
      );
      const ended = new Promise<boolean>((resolve) => {
        finish = resolve;
      });
      player.on("end", () => finish(true));
      player.on("error", () => finish(false));
      timer = setTimeout(() => finish(false), 180000);
      void player.play().catch(() => finish(false));
      return await ended;
    } catch {
      return false;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      try {
        player?.dispose();
      } catch {}
      await unlink(path).catch(() => {});
    }
  })();
  return {
    done,
    stop() {
      stopped = true;
      finish(false);
    },
  };
}
