import type { RankHomeFilter } from "../core/rankHome";
import { signal } from "nsh";
import { rankingBoards } from "../core/rankingCatalog";
import {
  combine,
  dayKey,
  recentSample,
  record,
  readHistory,
  validateRows,
} from "../core/rankHistory";
import type { Desktop } from "../persistence/ports";
import type { Services } from "./ports";

export const rankSettingsKey = "ranks.settings.v1";
type Board = (typeof rankingBoards)[number];
type Extra = {
  homePreference?: unknown;
  viewedSourceIds?: unknown;
  lastAutoDate?: unknown;
  lastAutoSummary?: unknown;
};
const sources = new Map(rankingBoards.map((b) => [b.id, b]));
function recent(settings: Extra) {
  const ids = Array.isArray(settings.viewedSourceIds)
    ? settings.viewedSourceIds
    : [];
  return [...new Set<number>(ids.filter((id) => sources.has(id)))].slice(0, 12);
}

// Only the ranking page starts a daily run. Its lifetime is independent of
// the foreground source, so switching tabs doesn't restart the queue.
export function createRankSchedule(
  disk: Desktop,
  services: Pick<Services, "fanqie" | "qimao" | "qidian">,
) {
  const status = signal(""),
    running = signal(false);
  let active: AbortController | undefined;
  let pending = Promise.resolve();
  async function read(): Promise<Extra> {
    const data = JSON.parse(
      (await disk.storage.getItem(rankSettingsKey)) ?? "{}",
    );
    if (!data || typeof data !== "object" || Array.isArray(data)) throw Error();
    return data;
  }
  function edit(update: (data: Extra) => Extra) {
    const next = pending.then(async () => {
      const data = await read();
      const value = update(data);
      if (value !== data)
        await disk.storage.setItem(rankSettingsKey, JSON.stringify(value));
    });
    pending = next.catch(() => status.set("榜单抓取设置未保存"));
    return next;
  }
  const home = signal<unknown>(null),
    savingHome = signal(false);
  let version = 0;
  async function loadHome() {
    const id = ++version;
    try {
      const settings = await read();
      if (id === version) home.set(settings.homePreference ?? null);
    } catch {
      if (id === version) home.set(null);
    }
  }
  async function saveHome(value: RankHomeFilter | null) {
    if (savingHome()) return false;
    savingHome.set(true);
    ++version;
    try {
      await edit((data) => ({ ...data, homePreference: value }));
      home.set(value);
      return true;
    } finally {
      savingHome.set(false);
    }
  }
  function view(file: string) {
    if (!disk.dataDir) return;
    const board = rankingBoards.find((b) => b.file === file);
    if (!board) return;
    void edit((data) => {
      const ids = recent(data);
      if (ids[0] === board.id) return data;
      return {
        ...data,
        viewedSourceIds: [
          board.id,
          ...ids.filter((id) => id !== board.id),
        ].slice(0, 12),
      };
    });
  }
  async function refresh(board: Board, signal: AbortSignal) {
    const path = disk.dataDir + "/" + board.file;
    const check = () => {
      if (signal.aborted) throw Error();
    };
    const saved = async () => {
      const exists = (await disk.rankFiles()).some(
        (f) => f.name === board.file,
      );
      return exists ? await disk.readText(path) : "[]";
    };
    const before = await saved();
    const history = readHistory(before);
    check();
    const now = Date.now(),
      day = dayKey(new Date(now));
    if (history.some((s) => s.day > day)) throw Error();
    if (history.some((s) => recentSample(s, now, false))) return false;
    const pages = [];
    for (let i = 1; i <= (board.platform === "fanqie" ? 1 : 5); i++) {
      check();
      const rows =
        board.platform === "fanqie"
          ? await services.fanqie?.(board.code, signal)
          : board.platform === "qidian"
            ? await services.qidian?.(board.code, i, signal)
            : await services.qimao(board.girl, i, board.chart!, signal);
      if (!rows) throw Error();
      validateRows(rows);
      pages.push(rows);
    }
    check();
    const rows = pages.length === 1 ? pages[0] : combine(pages);
    if ((await saved()) !== before) throw Error();
    check();
    const fetchedAt = Date.now(),
      captured = dayKey(new Date(fetchedAt));
    if (captured < day) throw Error();
    const { samples } = record(history, { day: captured, rows, fetchedAt });
    await disk.atomic(path, JSON.stringify(samples));
    return true;
  }
  async function run(open: () => boolean, updated: (file: string) => void) {
    if (!disk.dataDir || active || !open()) return;
    const controller = (active = new AbortController());
    const current = () => !controller.signal.aborted && open();
    running.set(true);
    try {
      await pending;
      const settings = await read(),
        today = dayKey(new Date());
      if (!current()) return;
      if (settings.lastAutoDate === today) {
        status.set(
          typeof settings.lastAutoSummary === "string"
            ? settings.lastAutoSummary
            : "",
        );
        return;
      }
      const targets = recent(settings).slice(0, 6);
      let ok = 0,
        failed = 0;
      for (const id of targets) {
        if (!current()) return;
        const b = sources.get(id)!;
        status.set(
          "正在自动抓取 " +
            (ok + failed + 1) +
            "/" +
            targets.length +
            " 个榜单",
        );
        try {
          if ((await refresh(b, controller.signal)) && current())
            updated(b.file);
          ok++;
        } catch {
          failed++;
        }
        if (!current()) return;
        await new Promise<void>((resolve) =>
          setTimeout(resolve, 1200 + Math.random() * 800),
        );
      }
      if (!current()) return;
      const summary = targets.length
        ? "今日自动抓取 " +
          ok +
          " 个榜单" +
          (failed ? "，失败 " + failed + " 个" : "")
        : "暂无常看榜单，浏览一次后自动纳入";
      await edit((data) =>
        current()
          ? { ...data, lastAutoDate: today, lastAutoSummary: summary }
          : data,
      );
      if (!current()) return;
      status.set(summary);
    } catch {
      if (current()) status.set("榜单抓取设置读取或保存失败");
    } finally {
      if (active === controller) {
        active = undefined;
        running.set(false);
      }
    }
  }
  function stop() {
    active?.abort();
    active = undefined;
    running.set(false);
    status.set("");
  }
  return {
    run,
    view,
    stop,
    running,
    status,
    home,
    loadHome,
    saveHome,
    savingHome,
    drain: () => pending,
  };
}
