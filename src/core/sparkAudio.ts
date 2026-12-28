export type VoiceFormat = "wav" | "mp3";
export const linuxAudioTip =
  "请检查音频输出和 GStreamer。Omarchy 需 gst-plugins-good，Ubuntu 需 gstreamer1.0-plugins-good。";
export const audioUnknown = "无法检查 GStreamer，请确认 gst-inspect-1.0 可用。";
export async function checkAudio(
  format: VoiceFormat,
  inspect: (element: string) => Promise<boolean>,
) {
  try {
    const missing: string[] = [];
    if (format === "wav") {
      if (!(await inspect("wavparse"))) missing.push("wavparse");
    } else {
      if (!(await inspect("mpegaudioparse"))) missing.push("mpegaudioparse");
      if (!(await inspect("mpg123audiodec")) && !(await inspect("avdec_mp3")))
        missing.push("mpg123audiodec");
    }
    return missing.length
      ? "检查工具未检测到 " + missing.join("、") + "。" + linuxAudioTip
      : "";
  } catch {
    // An unavailable inspector is not evidence of a missing decoder.
    return audioUnknown;
  }
}

// Only advancing playback time counts. A loaded file, a resolved play()
// request or repeated progress at zero can still mean a stalled decoder.
type Player = { done: Promise<boolean>; stop(): void };
type Outcome = "end" | "failed" | "startup" | "stalled" | "cancelled";
export function monitorVoice(
  start: (progress: (seconds: number) => void) => Player,
  started: () => void,
) {
  let player: Player | undefined, timer: ReturnType<typeof setTimeout>;
  let last = 0,
    settled = false,
    resolve!: (outcome: Outcome) => void;
  const done = new Promise<Outcome>((finish) => {
    resolve = finish;
  });
  function finish(outcome: Outcome) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolve(outcome);
    if (
      outcome === "startup" ||
      outcome === "stalled" ||
      outcome === "cancelled"
    ) {
      try {
        player?.stop();
      } catch {
        /* Already released by the host. */
      }
    }
  }
  timer = setTimeout(() => finish("startup"), 5000);
  try {
    player = start((seconds) => {
      if (settled || !Number.isFinite(seconds) || seconds <= last) return;
      clearTimeout(timer);
      timer = setTimeout(() => finish("stalled"), 20000);
      if (last === 0) started();
      last = seconds;
    });
    player.done.then(
      (ok) => finish(ok ? "end" : "failed"),
      () => finish("failed"),
    );
  } catch {
    finish("failed");
  }
  return { done, stop: () => finish("cancelled") };
}

export async function diagnoseVoice(check: () => Promise<string>) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      check(),
      new Promise<string>((resolve) => {
        timeout = setTimeout(() => resolve(audioUnknown), 1200);
      }),
    ]);
  } catch {
    return audioUnknown;
  } finally {
    clearTimeout(timeout);
  }
}
