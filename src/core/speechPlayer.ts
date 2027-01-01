import { maxSpeechBytes, type SpeechAudio } from "./speech.ts";

// The decoder accepts encoded bytes. A token belongs to one native worker.
// Poll returns elapsed media milliseconds or -1 end, -2 stop, -3 failure,
// -5 teardown unknown. Only a stop poll can receive -9 / -10 (verified
// Linux owned stop / EOS). A silent route never acknowledges release.
export type MemorySpeech = {
  begin(bytes: Uint8Array, speed: number, gain: number): number;
  poll(token: number, stop: boolean): number;
  silentRoute?(token: number): boolean;
  failure?(token: number): number;
};

type Decoder = {
  on(name: "end" | "error", handle: () => void): void;
  on(name: "progress", handle: (e: { currentTime: number }) => void): void;
  play(): Promise<unknown>;
  dispose(): void;
};

export type SpeechReceipt = {
  playback: "pending" | "ended" | "stopped" | "failed";
  player: "pending" | "not-created" | "disposed" | "unconfirmed";
  device: "not-observed";
  copy: "not-created";
};

function source(audio: SpeechAudio) {
  let raw = "";
  for (let i = 0; i < audio.bytes.length; i += 8192)
    raw += String.fromCharCode(...audio.bytes.subarray(i, i + 8192));
  return "data:audio/" + (audio.format === "mp3" ? "mpeg" : "wav") + ";base64," + btoa(raw);
}

// No app-created file or cleanup retry, including when the decoder fails.
// Do not pass a source URL, a native exception or an audio payload to UI.
export function memoryPlayer(
  audio: SpeechAudio,
  rate: number,
  volume: number,
  progress: ((seconds: number) => void) | undefined,
  open: (uri: string) => Decoder,
  native?: MemorySpeech,
) {
  const receipt: SpeechReceipt = {
    playback: "pending", player: "pending", device: "not-observed", copy: "not-created",
  };
  let decoder: Decoder | undefined, token: number | undefined;
  let tick: ReturnType<typeof setTimeout> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let resolve!: (ok: boolean) => void;
  const done = new Promise<boolean>(finish => { resolve = finish; });
  let stopping = false, failed = false, failure = 0, observing = false;
  let diagnosticMissing = false;
  let confirm!: (ok: boolean) => void;
  const confirmedRelease = new Promise<boolean>(finish => { confirm = finish; });

  // The worker publishes the cause before shutdown, which can itself stall.
  function firstFailure() {
    if (!failure && token !== undefined && (receipt.player === "pending" || observing)) {
      try {
        const code = native?.failure?.(token);
        if (typeof code === "number" && Number.isInteger(code) && code >= 0) failure = code;
        else diagnosticMissing = true;
      } catch { diagnosticMissing = true; }
    }
    return failure;
  }

  function finish(ok: boolean, uncertain = false) {
    if (receipt.player !== "pending") return;
    clearTimeout(tick);
    clearTimeout(timeout);
    clearTimeout(deadline);
    receipt.playback = failed ? "failed" : stopping ? "stopped" : ok ? "ended" : "failed";
    if (!ok) firstFailure();
    // Latch before dispose, since a host may synchronously dispatch error/end.
    receipt.player = uncertain ? "unconfirmed" : decoder || token !== undefined
      ? "disposed" : "not-created";
    try { decoder?.dispose(); } catch { receipt.player = "unconfirmed"; }
    decoder = undefined;
    resolve(receipt.playback === "ended");
  }
  function poll() {
    if (!native || token === undefined || (!observing && receipt.player !== "pending")) return;
    try {
      const status = native.poll(token, stopping);
      if (!Number.isInteger(status)) throw Error();
      // failure() is a token-scoped, non-consuming read, also valid just
      // after poll consumed the terminal. Never upgrade conflicting evidence.
      const strict = stopping && (status === -9 || status === -10);
      if (observing || strict) firstFailure();
      if (status < 0) {
        // There is exactly one consumer, even across the deadline. A late
        // receipt may retire the fence, never change the original result.
        const verified = strict && !failed && !failure && !diagnosticMissing;
        observing = false;
        confirm(verified);
        return finish(status === -1 || verified, !verified && ![-1, -2, -3].includes(status));
      }
      if (!stopping && status) progress?.(status / 1000);
      tick = setTimeout(poll, observing ? 250 : stopping ? 15 : 40);
    } catch {
      observing = false;
      confirm(false);
      if (!stopping) {
        try { native.poll(token, true); } catch { /* unconfirmed */ }
      }
      finish(false, true);
    }
  }
  function stop() {
    if (stopping || receipt.player !== "pending") return;
    stopping = true;
    if (token === undefined) return finish(false);
    clearTimeout(tick);
    deadline = setTimeout(() => {
      if (receipt.player !== "pending") return;
      finish(false, true);
      observing = true;
      tick = setTimeout(poll, 100);
    }, 2400);
    poll();
  }
  try {
    if (!audio.bytes.length || audio.bytes.length > maxSpeechBytes ||
        !["mp3", "wav"].includes(audio.format) || !(rate >= 0.5 && rate <= 2) ||
        !(volume >= 0 && volume <= 1)) throw Error();
    if (!progress) timeout = setTimeout(() => { failed = true; stop(); }, 180000);
    if (native) {
      token = native.begin(audio.bytes, Math.round(rate * 1000), Math.round(volume * 1000));
      poll();
    } else {
      decoder = open(source(audio));
      decoder.on("end", () => finish(true));
      decoder.on("error", () => finish(false));
      decoder.on("progress", e => {
        if (!stopping && receipt.player === "pending") progress?.(e.currentTime);
      });
      void decoder.play().catch(() => finish(false));
    }
  } catch { finish(false); }
  return {
    done, stop, confirmedRelease,
    silentRoute() {
      if (stopping || token === undefined || receipt.player !== "pending") return false;
      try { return native?.silentRoute?.(token) === true; } catch { return false; }
    },
    failure: firstFailure,
    receipt: (): SpeechReceipt => ({ ...receipt }),
    released: () => receipt.player === "disposed" || receipt.player === "not-created",
  };
}
