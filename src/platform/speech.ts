import { AudioPlayer, platform } from "nsh";
import process from "process";
import { legacyCopies } from "./speechFiles";
import type { SpeechAudio } from "../core/speech";
import { memoryPlayer, type MemorySpeech } from "../core/speechPlayer";
import { localSpeech } from "../core/reading";

export async function recoverSpeech(warn: (message: string) => void) {
  if (!process.dataDir) return;
  const found = await legacyCopies(process.dataDir).catch(() => undefined);
  if (found !== false) warn(found
    ? "发现旧版临时语音副本，无法确认归属，已保留。请检查应用数据目录"
    : "无法核实旧版临时语音副本，未删除任何文件");
}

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

export function playSpeech(
  audio: SpeechAudio,
  rate: number,
  volume: number,
  progress?: (seconds: number) => void,
  native?: MemorySpeech,
) {
  // NSH 0.10.1 on macOS treats data URLs as paths. Sound.load also
  // writes a temporary file. Only the native memory bridge is suitable.
  if (platform.os === "macos" && !native) {
    return {
      done: Promise.resolve(false),
      stop() {},
      problem: () => "当前 macOS 开发入口未加载语音播放桥。请先保存草稿，再从 mac-target.mjs 生成的目录启动完整版。",
    };
  }
  return memoryPlayer(audio, rate, volume, progress,
    uri => new AudioPlayer(uri, { rate, volume }), native);
}
