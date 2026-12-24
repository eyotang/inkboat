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
const access = "github.release.read";
const pendingKey = "update.pending";
const autoKey = "update.automatic";

export function createUpdates(
  disk: Desktop,
  session: Session,
  closing: ReturnType<typeof createClosing>,
  toast: ReturnType<typeof createToasts>,
  blocked: () => boolean,
) {
  if (!disk.updater) return;
  const native = disk.updater;
  const phase = signal<Phase>("idle");
  const release = signal<Release | null>(null);
  const percent = signal(0);
  const automatic = signal(true);
  const authorized = signal(false);
  const notice = (msg: string, bad = false) =>
    toast.show("updateNotice", msg, bad ? "warning" : undefined);
  let generation = 0,
    worker: number | undefined;
  let manual = false;
  const stop = () => {
    if (phase() === "installing") return;
    generation++;
    if (worker !== undefined) native.stop(worker);
    worker = undefined;
    phase.set("idle");
    percent.set(0);
  };
  async function run(download: boolean, silent = false) {
    if (phase() !== "idle" || disposed) return;
    const expected = download ? release()?.version : "";
    if (download && (!expected || (release()?.delta ?? 0) <= 0)) return;
    if (!download && !silent) release.set(null);
    if (!silent) manual = true;
    const ticket = ++generation;
    phase.set(download ? "downloading" : "checking");
    percent.set(0);
    try {
      const token = await disk.credentials?.getItem(access);
      if (ticket !== generation) return;
      const id = await native.begin(
        token ?? "",
        bundledVersion,
        expected ?? "",
      );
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
          if (item.delta > 0)
            notice(
              "发现砚舟新版本 " + item.version + "，可在「检查更新」中下载",
            );
          else if (!silent) notice("砚舟已是最新");
          return;
        }
        if (event.ready === true) {
          percent.set(100);
          phase.set("ready");
          notice("更新包已验证，请在「检查更新」中确认安装");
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
      if (!silent && ticket === generation)
        notice(
          e instanceof Error ? e.message : "更新检查失败，请稍后重试",
          true,
        );
    } finally {
      if (ticket === generation && phase() !== "ready") stop();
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
  async function setAccess(value: string) {
    if (phase() !== "idle" || !disk.credentials) return false;
    const token = value.trim();
    if (token && !/^[A-Za-z0-9_]{20,255}$/.test(token)) {
      notice("请填写有效的 GitHub 只读令牌", true);
      return false;
    }
    try {
      if (token) await disk.credentials.setItem(access, token);
      else await disk.credentials.removeItem(access);
      authorized.set(!!token);
      release.set(null);
      notice(token ? "已保存更新授权" : "已移除更新授权");
      return true;
    } catch {
      notice("更新授权保存失败", true);
      return false;
    }
  }
  async function toggle() {
    const next = !automatic();
    try {
      await disk.storage.setItem(autoKey, next ? "1" : "0");
      automatic.set(next);
    } catch {
      notice("更新设置保存失败", true);
    }
  }
  let disposed = false;
  const init = (async () => {
    try {
      automatic.set((await disk.storage.getItem(autoKey)) !== "0");
      authorized.set(!!(await disk.credentials?.getItem(access)));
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
  const timer = setTimeout(async () => {
    await init;
    if (!disposed && !manual && automatic() && session.ready())
      void run(false, true);
  }, 8000);
  cleanup(() => {
    disposed = true;
    clearTimeout(timer);
    stop();
  });
  return {
    phase,
    release,
    percent,
    automatic,
    authorized,
    setAccess,
    toggle,
    stop,
    check: () => run(false),
    download: () => run(true),
    install,
  };
}
