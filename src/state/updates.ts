import { updateSchedule, type UpdateMode } from "./updateSchedule";
import { cleanup, signal } from "nsh";
import { bundledVersion, readRelease } from "../core/release";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { createClosing } from "./closing";
import type { createToasts } from "./toasts";

type Release = ReturnType<typeof readRelease> & {
  size?: number;
  platform?: string;
};
type Phase = "idle" | "checking" | "downloading" | "ready" | "installing";
const pendingKey = "update.pending";
const offerKey = "update.offer";

export function createUpdates(
  disk: Desktop,
  session: Session,
  closing: ReturnType<typeof createClosing>,
  toast: ReturnType<typeof createToasts>,
  blocked: () => boolean,
  probe?: (signal: AbortSignal) => Promise<string>,
) {
  if (!disk.updater) return;
  const native = disk.updater;
  const phase = signal<Phase>("idle");
  const release = signal<Release | null>(null);
  const percent = signal(0);
  const schedule = updateSchedule(
    disk.storage,
    session.ready,
    () => phase() === "idle",
    () => void run(false, true),
    native.route,
    probe &&
      (async (signal) => {
        const raw = await probe(signal);
        // A cancelled or already announced offer must not start another download.
        return release()?.version === JSON.parse(raw).version ? "{}" : raw;
      }),
  );
  const notice = (msg: string, bad = false) =>
    toast.show("updateNotice", msg, bad ? "warning" : undefined);
  let generation = 0,
    worker: number | undefined;
  let disposed = false,
    background = false;
  let watchdog: number | undefined;
  function reset() {
    clearTimeout(watchdog);
    generation++;
    if (worker !== undefined) native.stop(worker);
    worker = undefined;
    background = false;
    phase.set("idle");
    percent.set(0);
  }
  function stop() {
    if (phase() === "installing" || phase() === "idle") return;
    const checking = phase() === "checking";
    reset();
    schedule.settle(checking ? "cancelled" : "success");
  }
  async function run(download: boolean, silent = false) {
    await init;
    if (
      phase() !== "idle" ||
      disposed ||
      (silent &&
        (schedule.mode() === "off" || (download && schedule.mode() !== "auto")))
    )
      return;
    if (!schedule.online()) {
      if (!silent) notice("当前离线，请联网后重试", true);
      schedule.settle("failed");
      return;
    }
    const expected = download ? release()?.version : "";
    if (download && (!expected || (release()?.delta ?? 0) <= 0)) return;
    schedule.pause();
    background = silent;
    const ticket = ++generation;
    phase.set(download ? "downloading" : "checking");
    percent.set(0);
    if (!download)
      watchdog = setTimeout(() => {
        if (ticket !== generation) return;
        reset();
        schedule.settle("failed");
        if (!silent) notice("检查更新超时，请稍后重试", true);
      }, 45000);
    try {
      const id = await native.begin(bundledVersion, expected ?? "");
      if (ticket !== generation) return native.stop(id);
      worker = id;
      for (;;) {
        const line = await native.receive(id);
        if (ticket !== generation) return;
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (!download) {
          const item = readRelease(line, bundledVersion);
          if (
            item.delta > 0 ||
            !release()?.notes ||
            release()?.version !== item.version
          )
            release.set({
              ...item,
              size: event.size,
              platform: event.platform,
            });
          // Cache the offer only. Every download rechecks the pinned signed manifest.
          if (item.delta > 0)
            void disk.storage.setItem(offerKey, line).catch(() => {});
          else void disk.storage.removeItem(offerKey).catch(() => {});
          reset();
          if (item.delta > 0 && silent && schedule.mode() === "auto")
            return run(true, true);
          schedule.settle("success");
          if (!silent)
            notice(
              item.delta > 0
                ? "发现砚舟新版本 " + item.version + "，可在「检查更新」中下载"
                : "砚舟已是最新",
            );
          return;
        }
        if (event.ready === true) {
          percent.set(100);
          phase.set("ready");
          schedule.settle("success");
          if (!silent) notice("更新包已验证，请在「检查更新」中确认安装");
          return;
        }
        if (
          !Number.isInteger(event.percent) ||
          event.percent < 0 ||
          event.percent > 100
        )
          throw Error("下载进度无效");
        percent.set(event.percent);
      }
    } catch (e) {
      if (ticket !== generation) return;
      reset();
      schedule.settle("failed");
      if (!silent)
        notice(
          e instanceof Error ? e.message : "更新检查失败，请稍后重试",
          true,
        );
    }
  }
  async function install() {
    const item = release(),
      id = worker;
    if (id === undefined || phase() !== "ready" || !item || item.delta <= 0)
      return;
    if (blocked() || !session.ready() || session.failed() || closing.busy())
      return notice("请先完成当前任务并保存作品，再安装更新", true);
    phase.set("installing");
    try {
      const ok = await closing.prepareUpdate(async () => {
        await session.repo.snapshot(session.data());
        await disk.storage.setItem(
          pendingKey,
          JSON.stringify({ version: item.version, notes: item.notes }),
        );
        await disk.flushConfig?.();
      });
      if (!ok || blocked() || !session.ready() || session.failed()) {
        const warning = closing.warning();
        closing.cancel();
        throw Error(warning || "作品或配置未能完整备份，已暂停更新");
      }
      native.install(id);
      native.quit();
    } catch (e) {
      await disk.storage.removeItem(pendingKey).catch(() => {});
      phase.set("ready");
      notice(e instanceof Error ? e.message : "安装失败，请重试", true);
    }
  }
  async function setMode(next: UpdateMode) {
    try {
      await schedule.change(next);
      if (
        background &&
        ((phase() === "checking" && next === "off") ||
          (phase() === "downloading" && next !== "auto"))
      )
        stop();
    } catch {
      notice("更新设置保存失败", true);
    }
  }
  const init = (async () => {
    await schedule.init;
    try {
      const saved = await disk.storage.getItem(offerKey);
      if (saved && !disposed) {
        const offer = readRelease(saved, bundledVersion);
        if (offer.delta > 0)
          release.set({ ...offer, size: JSON.parse(saved).size });
        else await disk.storage.removeItem(offerKey);
      }
    } catch {
      await disk.storage.removeItem(offerKey).catch(() => {});
    }
    try {
      const pending = await disk.storage.getItem(pendingKey);
      if (!pending || disposed) return;
      const item = readRelease(pending, bundledVersion);
      await disk.storage.removeItem(pendingKey);
      if (item.version === bundledVersion) {
        release.set(item);
        notice(
          "已更新到砚舟 " + bundledVersion + "，可在「检查更新」查看更新内容",
        );
      } else if (item.delta > 0)
        notice("上次升级未完成，当前仍为 " + bundledVersion, true);
    } catch {
      notice("读取更新设置失败", true);
    }
  })();
  cleanup(() => {
    disposed = true;
    if (phase() !== "installing") reset();
  });
  return {
    phase,
    release,
    percent,
    mode: schedule.mode,
    setMode,
    stop,
    check: () => run(false),
    download: () => run(true),
    install,
  };
}
