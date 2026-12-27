import {
  cleanup,
  effect,
  lifecycle,
  network,
  signal,
  untracked,
  wakeCount,
} from "nsh";
import { bundledVersion, updateNudge } from "../core/release";
import type { StoragePort } from "../persistence/ports";

export type UpdateMode = "auto" | "notify" | "off";
const hour = 3600000;
const day = 24 * hour;
const halfHour = hour / 2;
const modeKey = "update.automatic";
const scheduleKey = "update.schedule";

export function updateSchedule(
  storage: StoragePort,
  ready: () => boolean,
  idle: () => boolean,
  check: () => void,
  route?: () => boolean,
  probe?: (signal: AbortSignal) => Promise<string>,
) {
  const mode = signal<UpdateMode>("auto");
  let last = 0,
    retryAt = 0,
    failures = 0,
    lastProbe = 0,
    handled = "",
    lastRecovery = 0;
  let started = false,
    disposed = false;
  let timer: number | undefined, startup: number | undefined;
  let request: AbortController | undefined;
  const enabled = () => started && !disposed && mode() !== "off";
  const persist = () =>
    storage
      .setItem(
        scheduleKey,
        JSON.stringify({
          last,
          retryAt,
          failures,
          lastProbe,
          handled,
          lastRecovery,
        }),
      )
      .catch(() => {});
  const init = (async () => {
    const saved = await storage.getItem(modeKey);
    mode.set(
      saved === "0" || saved === "off"
        ? "off"
        : saved === "notify"
          ? "notify"
          : "auto",
    );
    const raw = await storage.getItem(scheduleKey);
    if (!raw) return;
    const state = JSON.parse(raw);
    const now = Date.now();
    const time = (v: number, max = now) =>
      Number.isSafeInteger(v) && v > 0 && v <= max ? v : 0;
    last = time(state.last);
    lastRecovery = time(state.lastRecovery);
    lastProbe = time(state.lastProbe);
    retryAt = time(state.retryAt, now + 6 * hour);
    failures = time(state.failures, 4);
    handled = typeof state.handled === "string" ? state.handled : "";
  })().catch(() => mode.set("off"));

  let offline = false,
    resumeAt = 0;
  let routeTimer: number | undefined;
  function online() {
    const state = network();
    return state.online && (state.kind !== "unknown" || !route || route());
  }
  // NSH reports unknown on GTK and Win32. Sample local routes only while
  // waiting for connectivity or retrying, never by pinging the update servers.
  function refreshRoute() {
    clearTimeout(routeTimer);
    if (!enabled()) return;
    const lost = !online();
    if (network().kind === "unknown" && route && (lost || failures))
      routeTimer = setTimeout(refreshRoute, 10000);
    if (lost === offline) return;
    offline = lost;
    if (lost) {
      resumeAt = 0;
      pause();
    } else {
      resumeAt = Date.now() + 30000;
      arm();
    }
  }
  effect(() => {
    network();
    untracked(refreshRoute);
  });
  function arm() {
    clearTimeout(timer);
    if (!enabled() || !idle() || offline) return;
    const next = retryAt || (last ? last + day : 0);
    const reminder = probe && !retryAt ? lastProbe + halfHour : Infinity;
    timer = setTimeout(
      () => tick(),
      Math.max(0, (resumeAt || Math.min(next, reminder)) - Date.now()),
    );
  }
  async function reminder() {
    if (!probe || request) return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 5000);
    lastProbe = Date.now();
    void persist();
    try {
      const id = updateNudge(await probe(controller.signal), bundledVersion);
      if (
        id &&
        id !== handled &&
        !controller.signal.aborted &&
        enabled() &&
        idle()
      ) {
        handled = id;
        void persist();
        check();
      }
    } catch {
      // A reminder is optional. Never fall back to GitHub for this poll.
    } finally {
      clearTimeout(timeout);
      if (request === controller) request = undefined;
      arm();
    }
  }
  function tick(resumed = false) {
    if (!enabled() || !idle()) return;
    refreshRoute();
    if (offline) return;
    const now = Date.now();
    if (now < resumeAt) return arm();
    const recovered = resumeAt > 0;
    resumeAt = 0;
    const retryEarly =
      recovered &&
      failures > 0 &&
      (!lastRecovery || now - lastRecovery >= 300000);
    if (
      retryEarly ||
      (retryAt ? now >= retryAt : !last || now - last >= day || now < last)
    ) {
      if (recovered) {
        lastRecovery = now;
        void persist();
      }
      check();
      return;
    }
    if (
      probe &&
      !retryAt &&
      now - lastProbe >= (resumed ? 5 * 60000 : halfHour)
    )
      void reminder();
    arm();
  }
  function pause() {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
  }
  function settle(result: "success" | "failed" | "cancelled") {
    lastProbe = Date.now();
    if (result === "failed") {
      retryAt = lastProbe + Math.min(6, 2 ** failures) * hour;
      failures = Math.min(4, failures + 1);
    } else {
      if (result === "success") last = lastProbe;
      retryAt = result === "cancelled" ? lastProbe + hour : 0;
      failures = 0;
    }
    void persist();
    refreshRoute();
    arm();
  }
  async function start() {
    await init;
    if (started || disposed) return;
    started = true;
    clearTimeout(fallback);
    clearTimeout(startup);
    tick(true);
  }
  const fallback = setTimeout(start, 15000);
  effect(() => {
    if (ready() && !started && startup === undefined)
      startup = setTimeout(start, 3000);
  });
  let wakes = wakeCount(),
    active = lifecycle();
  effect(() => {
    const current = wakeCount(),
      state = lifecycle();
    const resumed =
      wakes !== current || (state === "active" && active !== state);
    wakes = current;
    active = state;
    if (resumed) untracked(() => tick(true));
  });
  cleanup(() => {
    disposed = true;
    clearTimeout(routeTimer);
    clearTimeout(startup);
    clearTimeout(fallback);
    pause();
  });
  return {
    mode,
    online,
    init,
    pause,
    settle,
    async change(next: UpdateMode) {
      await init;
      await storage.setItem(modeKey, next);
      mode.set(next);
      if (next === "off") {
        clearTimeout(routeTimer);
        resumeAt = 0;
        offline = false;
        pause();
      } else tick();
    },
  };
}
