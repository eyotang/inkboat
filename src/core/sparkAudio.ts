export type VoiceFormat = "wav" | "mp3";
export const linuxAudioTip =
  "请检查音频输出和 GStreamer。请确认 gst-plugins-base、gst-plugins-good 可用。";
export const audioUnknown = "无法检查 GStreamer，请确认 gst-inspect-1.0 可用。";
export const audioTimeout = "GStreamer 检查超时，请稍后重试。";

// Linux stream::Failure. A secondary tool can offer clues for an unknown
// cause, but must never replace a specific error from this playback.
export function playbackIssue(player?: VoicePlayer) {
  switch (player?.failure?.()) {
    case 1: return { text: "GStreamer 初始化失败，请检查运行环境。" };
    case 2: return { text: "语音播放管线创建失败。", inspect: true };
    case 3: return { text: "缺少自动音频输出组件（autoaudiosink）。请补齐 gst-plugins-good 后重启砚舟。" };
    case 4: return { text: "语音播放管线缺少组件。", inspect: true };
    case 5: return { text: "无法创建语音输入流，请重试。" };
    case 6: return { text: "语音预加载失败。", inspect: true };
    case 7: return { text: "语音播放阶段出错。", inspect: true };
    case 8: return { text: "缺少解码器，请检查对应格式的 GStreamer 解码插件。" };
    case 9: return { text: "语音解码失败，请检查音频格式或文件是否完整。" };
    case 10: return { text: "无法打开或写入音频输出设备，请检查设备和权限。" };
    case 12: return { text: "语音输出中断，请检查音频设备后重试。", interrupted: true };
    case 13: return { text: "播放时钟丢失，语音中断，请检查音频输出后重试。", interrupted: true };
    case 14: return { text: "语音输出连接已中断，请检查输出设备后重试。", interrupted: true };
    case 15: return { text: "严格验收无法使用自持输出，请检查 PipeWire 和 GStreamer 运行库。" };
    case 16: return { text: "严格验收未能确认本次输出连接，请检查 PipeWire 观测能力。" };
    case 11: return { text: "GStreamer 缺少播放插件。", inspect: true };
  }
}

export async function checkAudio(
  format: VoiceFormat,
  inspect: (element: string) => Promise<boolean>,
) {
  try {
    const missing: string[] = [];
    for (const name of ["giostreamsrc", "decodebin", "audioconvert", "audioresample", "volume", "autoaudiosink"]) {
      if (!(await inspect(name))) missing.push(name);
    }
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
  } catch (error) {
    // A failed inspection cannot establish which components are missing.
    return (error as { code?: string } | null)?.code === "ETIMEDOUT" ? audioTimeout : audioUnknown;
  }
}

// Only advancing playback time counts. A loaded file, a resolved play()
// request or repeated progress at zero can still mean a stalled decoder.
type Player = { done: Promise<boolean>; stop(): void; silentRoute?(): boolean };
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
  function watchdog() {
    // A suspended, disconnected graph can legitimately stop advancing.
    // Do not turn a live, reversible observation into a terminal receipt.
    if (player?.silentRoute?.()) timer = setTimeout(watchdog, last ? 20000 : 5000);
    else finish(last ? "stalled" : "startup");
  }
  timer = setTimeout(watchdog, 5000);
  try {
    player = start((seconds) => {
      if (settled || !Number.isFinite(seconds) || seconds <= last) return;
      clearTimeout(timer);
      timer = setTimeout(watchdog, 20000);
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
        timeout = setTimeout(() => resolve(audioTimeout), 1200);
      }),
    ]);
  } catch {
    return audioUnknown;
  } finally {
    clearTimeout(timeout);
  }
}

// Linux only. A terminal receipt covers drop/drain AND close. A timeout
// reported by monitorVoice is never itself proof of release.
export type PcmPort = {
  play(wav: Uint8Array): number;
  poll(token: number, stop: boolean): number;
};
export const outputLocked = "语音输出释放未确认，暂不能切书、播放或录音。请先保存草稿，等候确认或退出重开砚舟";
const outputErrors: Record<number, string> = {
  [-3]: "无法打开或配置默认音频输出，请检查设备和权限",
  [-4]: "语音输出中断，请检查默认音频输出后重试",
  [-5]: outputLocked,
  [-6]: "语音停止异常，输出已关闭，请重试",
  [-7]: "默认音频输出正忙，请稍后重试",
  [-8]: "语音输出超时，请检查默认音频输出后重试",
};

export function playPcm(port: PcmPort, wav: Uint8Array, progress: (seconds: number) => void) {
  const token = port.play(wav);
  let status = 0, stopping = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resolve!: (ok: boolean) => void;
  const done = new Promise<boolean>(finish => { resolve = finish; });
  function poll() {
    if (status < 0) return;
    try {
      status = port.poll(token, stopping);
      if (!Number.isInteger(status) || status > (wav.length - 44) / 2) throw Error();
      if (status < 0) {
        if (status < -8) status = -5;
        resolve(status === -1);
        return;
      }
      if (!stopping && status > 0) progress(status / 16000);
      timer = setTimeout(poll, stopping ? 15 : 40);
    } catch {
      // Best effort revocation. Never assume a thrown call freed the handle.
      try { port.poll(token, true); } catch {}
      status = -5;
      resolve(false);
    }
  }
  poll();
  return {
    done,
    problem: () => outputErrors[status] || "",
    released: () => status < 0 && status !== -5,
    stop() {
      if (stopping || status < 0) return;
      stopping = true;
      clearTimeout(timer);
      poll();
    },
    abandon() { clearTimeout(timer); },
  };
}

// One review per repository. An older recovery cannot clear a newer
// generation's alert. The review never consumes a native receipt itself.
export type OutputReview = { recovered: boolean; exitFromOutput?: boolean; update?: () => void };
export const outputReviews = new WeakMap<object, OutputReview>();

export type VoicePlayer = Player & {
  confirmedRelease?: Promise<boolean>;
  released?(): boolean;
  problem?(): string;
  failure?(): number;
  abandon?(): void;
};

// Memory playback reports player disposal, never physical device status. PCM.done
// follows the native receipt. Fence both routes on a missing acknowledgement.
export async function awaitOutput(player: VoicePlayer) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      player.done.then(() => player.released?.() === false ? outputLocked : ""),
      new Promise<string>(resolve => {
        timer = setTimeout(() => {
          player.abandon?.();
          resolve(outputLocked);
        }, 2500);
      }),
    ]);
  } catch {
    return outputLocked;
  } finally {
    clearTimeout(timer);
  }
}
