import { mediaLimit } from "./sparkMedia.ts";
import { monoPcm } from "./wave.ts";

export const micRate = 16000;
export const micLimit = mediaLimit - 44;
const windowSamples = micRate / 25; // 40 ms per bar, independent of UI/driver scheduling
export const barCount = 32;

export function recordingTime(samples: number) {
  const seconds = Math.floor(samples / micRate);
  return [Math.floor(seconds / 60), seconds % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}

// The waveform and the WAV share a single stream. A poll can contain a
// fraction of a window, several windows, or no new samples at all.
export function recordingTrack() {
  const chunks: Uint8Array[] = [];
  const bars = Array<number>(barCount).fill(0);
  let size = 0, sum = 0, count = 0, level = 0;
  function append(pcm: Uint8Array) {
    if (pcm.length % 2 || pcm.length + size > micLimit) throw Error("PCM");
    if (!pcm.length) return;
    chunks.push(pcm);
    size += pcm.length;
    const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    for (let i = 0; i < pcm.length; i += 2) {
      const sample = view.getInt16(i, true) / 32768;
      sum += sample * sample;
      if (++count !== windowSamples) continue;
      const rms = Math.sqrt(sum / count);
      // Compress quiet speech for display. Attack immediately, then decay
      // only as actual quieter samples arrive, never on a timer.
      level = Math.max(Math.sqrt(rms), level * 0.7);
      if (level < 0.01) level = 0;
      bars.shift();
      bars.push(level);
      sum = count = 0;
    }
  }
  function wave() {
    if (!size) throw Error("PCM");
    const bytes = monoPcm(size / 2, micRate);
    let offset = 44;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }
  return {
    append, wave,
    samples: () => size / 2,
    full: () => size === micLimit,
    bars: () => bars.slice(),
  };
}
