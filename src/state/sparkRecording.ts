import { signal } from "nsh";
import { recordingTrack, recordingTime } from "../core/sparkRecording";
import type { Desktop } from "../persistence/ports";

type Stream = {
  token: number;
  valid(): boolean;
  parked?: (bytes: Uint8Array) => void;
  reading?: boolean;
  track: ReturnType<typeof recordingTrack>;
  timer?: ReturnType<typeof setTimeout>;
  last: number;
  stopping: boolean;
  revoked: boolean;
  failure: string;
  remaining: number;
};

const errors = [
  "", "",
  "麦克风权限被拒绝，请在系统隐私设置中允许砚舟使用麦克风",
  "无法打开麦克风，请检查默认输入设备、占用情况和录音权限",
  "录音中断，请检查输入设备后重试",
  "麦克风释放未确认，已停用录音。请先保存已有草稿，退出并重新打开砚舟后再试",
  "麦克风停止异常，设备已关闭。本次录音未加入草稿，请重试",
];
const timeout = "麦克风释放超时。请重新检查释放状态";
const attempts = 234; // One bounded ~3.5 s wait per stop, cancellation or manual recheck.

export function sparkRecording(
  mic: Desktop["microphone"],
  working: ReturnType<typeof signal<boolean>>,
  protect: () => () => boolean,
  attach: (bytes: Uint8Array) => void,
  message: (text: string) => void,
) {
  const phase = signal<"idle" | "waiting" | "recording" | "stopping" | "releasing" | "timeout" | "failed">("idle");
  const bars = signal<number[]>([]);
  const time = signal("00:00");
  const problem = signal("");
  let stream: Stream | undefined;
  const waiting = new Set<(reason: string) => void>();

  function settle(reason: string) {
    for (const done of waiting) done(reason);
    waiting.clear();
  }
  function finish(s: Stream, reason = "", blocked = false) {
    if (stream !== s) return;
    stream = undefined;
    clearTimeout(s.timer);
    problem.set(blocked ? reason : "");
    phase.set(blocked ? "failed" : "idle");
    bars.set([]);
    working.set(false);
    // Only an unconfirmed release blocks recording across books.
    if (reason && (blocked || s.valid())) message(reason);
    settle(reason);
  }
  function again(s: Stream) {
    if (s.stopping || s.revoked) {
      if (--s.remaining <= 0 || Date.now() - s.last >= 3500) {
        // Keep a stopped take and its owner for an explicit recheck. No
        // unbounded poll, automatic restart or automatic draft replacement.
        const notice = timeout + (s.revoked
          ? "，仍无响应时请先保存已有草稿并重启砚舟"
          : "，或放弃本次录音以保留原稿");
        // Keep this notice in the recorder so a successful recheck clears it.
        problem.set(notice);
        phase.set("timeout");
        if (s.revoked) working.set(false);
        settle(notice);
        return;
      }
    }
    s.timer = setTimeout(() => poll(s), s.stopping || s.revoked ? 15 : 40);
  }

  function revoke(s: Stream, reason = "") {
    if (s !== stream || s.revoked) return;
    clearTimeout(s.timer);
    s.revoked = true;
    s.failure = reason;
    s.last = Date.now();
    s.remaining = attempts;
    problem.set("");
    phase.set("releasing");
    poll(s);
  }
  function cancel() {
    if (stream) revoke(stream);
  }
  function poll(s: Stream) {
    if (stream !== s) return;
    if (s.revoked) {
      // cancel revokes PCM on the first call. Only its receipt can unlock
      // another recording; an exception is never a release acknowledgement.
      let receipt: number;
      try { receipt = mic!.cancel(s.token); }
      catch { return again(s); }
      if (receipt === 0) return again(s);
      if (receipt === 1) return finish(s, s.failure);
      if (receipt === 6) return finish(s, s.failure || errors[6]);
      return finish(s, errors[5], true);
    }
    if (!s.valid()) return cancel();
    try {
      s.reading = true;
      const frame = mic!.read(s.token);
      s.reading = false;
      if (stream !== s || s.revoked) return;
      if (!s.valid()) return cancel();
      if (!frame.length || frame[0] > 1) {
        return revoke(s, errors[frame[0]] || errors[4]);
      }
      const track = s.track;
      if (frame.length > 1) {
        track.append(frame.subarray(1));
        if (!s.stopping) s.last = Date.now();
        const levels = track.bars();
        if (levels.some((v, i) => v !== bars()[i])) bars.set(levels);
        time.set(recordingTime(track.samples()));
        if (!s.stopping) phase.set("recording");
      }
      if (frame[0] === 1) {
        if ((!s.stopping && !track.full()) || !track.samples()) throw Error("PCM");
        // Status 1 already confirms release. Retire the token before exposing
        // the WAV. Never apply a late read to a new owner or replacement file.
        mic!.cancel(s.token);
        if (stream !== s || s.revoked) return;
        if (!s.valid()) return finish(s);
        (s.parked ?? attach)(track.wave());
        finish(s);
        message(s.parked ? "录音已放入原作品草稿，请在原书试听后保存" : track.full()
          ? "已达 4 MiB，录音已停止。请试听后保存灵感"
          : "录音已放入本书草稿，请试听后保存灵感");
        return;
      }
      if (track.full() && !s.stopping) {
        s.stopping = true;
        phase.set("stopping");
      }
      if (!s.stopping && Date.now() - s.last > (track.samples() ? 3500 : 61000))
        throw Error("timeout");
      again(s);
    } catch {
      revoke(s, errors[4]);
    }
  }

  function begin() {
    if (!mic || working() || stream || phase() !== "idle") return;
    const valid = protect();
    if (!valid()) return;
    message("");
    working.set(true);
    time.set("00:00");
    phase.set("waiting");
    try {
      const track = recordingTrack();
      const token = mic.begin();
      stream = { token, valid, track, last: Date.now(), stopping: false, revoked: false, failure: "", remaining: attempts };
      poll(stream);
    } catch {
      phase.set("idle");
      working.set(false);
      message(errors[3]);
    }
  }
  function stop() {
    const s = stream;
    if (!s || s.stopping || s.revoked || !s.track.samples()) return;
    if (!s.valid()) return cancel();
    s.stopping = true;
    s.last = Date.now();
    phase.set("stopping");
    clearTimeout(s.timer);
    try {
      mic!.stop(s.token);
      poll(s);
    } catch {
      revoke(s, errors[4]);
    }
  }
  function retry() {
    const s = stream;
    if (!s || phase() !== "timeout" || (s.revoked && working())) return;
    s.remaining = attempts;
    s.last = Date.now();
    problem.set("");
    working.set(true);
    phase.set(s.revoked ? "releasing" : "stopping");
    poll(s);
  }
  const processing = () => !!stream?.stopping && !stream.revoked;
  // A book change between polls cannot retarget the take. A reentrant
  // owner change inside a bridge call must still invalidate that stale read.
  function park(valid: () => boolean, deliver: (bytes: Uint8Array) => void) {
    const s = stream;
    if (!s || !processing() || s.reading) return false;
    if (!s.parked) {
      s.valid = valid;
      s.parked = deliver;
    }
    return true;
  }
  function leave() {
    if (processing()) return false;
    cancel();
    return true;
  }
  function prepareExit() {
    if (problem()) return Promise.resolve(problem());
    if (!stream) return;
    const result = new Promise<string>(resolve => waiting.add(resolve));
    leave();
    return result;
  }
  return { available: !!mic, phase, time, bars, begin, stop, cancel,
    prepareExit, leave, processing, park, retry, problem };
}
