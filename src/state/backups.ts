import type { createChapterSnapshots } from "./chapterSnapshots";
import { rotationSlot } from "../persistence/backupDisk";
import { createFolders } from "./folders";
import { signal, computed, cleanup, effect } from "nsh";
import { activity, monthGrid, statLabel } from "../core/calendar";
import {
  dailyAverage,
  reportBook,
  sameMonth,
  trendDates,
} from "../core/statistics";
import { decode } from "../core/library";
import { loadIncrement } from "../persistence/incremental";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createBackups(
  session: Session,
  { buffer, message, settingsOpen }: Navigation,
  disk: Desktop,
  snapshots: ReturnType<typeof createChapterSnapshots>,
) {
  const { ready, data, edit, repo } = session;
  const folders = createFolders(disk, session);
  const { dataDir, atomic } = disk;
  let archived = snapshots.supported ? -1 : 0;
  const month = signal(new Date()),
    currentOnly = signal(false);
  const pickedBook = signal<ReturnType<typeof session.b> | undefined>(
    undefined,
  );
  const selectedBook = () => {
    const book = pickedBook();
    return currentOnly()
      ? session.b()
      : book && data().books.includes(book)
        ? book
        : undefined;
  };
  const scope = () => reportBook(data(), selectedBook());
  function chooseBook(book?: ReturnType<typeof session.b>) {
    currentOnly.set(false);
    pickedBook.set(book);
  }
  function toggleScope() {
    const all = !selectedBook();
    pickedBook.set(undefined);
    currentOnly.set(all);
  }
  const grid = computed<ReturnType<typeof monthGrid>>(() =>
    monthGrid(scope(), month(), false),
  );
  function shift(delta: number) {
    month.set(new Date(month().getFullYear(), month().getMonth() + delta, 1));
  }
  const timedPath = (slot: number) =>
    folders.path() + "/inkboat-auto-" + slot + ".json";
  const backupStatus = signal("");
  const prefs = () => data().preferences;
  const range = signal<7 | 15 | 30>(7);
  const chosen = signal({ month: "", day: 0 });
  const today = signal(new Date());
  const clock = setInterval(() => {
    const next = new Date();
    if (next.toDateString() !== today().toDateString()) today.set(next);
  }, 60000);
  cleanup(() => clearInterval(clock));
  function chooseDay(d: number) {
    const g = grid();
    chosen.set({ month: g.title.split(" · ")[0], day: d });
  }
  function selected() {
    const g = grid(),
      { month, day: d } = chosen();
    if (!d || month !== g.title.split(" · ")[0]) return "点日期查看当日构成";
    return (
      month +
      " " +
      d +
      " 日 · 其他输入 " +
      statLabel(g.manual[d - 1]) +
      " · 模型采纳 " +
      statLabel(g.models[d - 1])
    );
  }
  const progress = computed<ReturnType<typeof activity>>(() =>
    activity(scope(), false, today(), range()),
  );
  const aiInput = signal(""),
    otherInput = signal("");
  const copiesInput = signal(""),
    dailyInput = signal(""),
    monthlyInput = signal("");
  function setPlan(otherDaily: number, modelDaily: number) {
    if (
      !ready() ||
      [otherDaily, modelDaily].some(
        (n) => !Number.isSafeInteger(n) || n < 0 || n > 50000,
      )
    )
      return false;
    edit(() =>
      Object.assign(prefs(), {
        otherDaily,
        modelDaily,
        daily: otherDaily + modelDaily,
      }),
    );
    otherInput.set("");
    aiInput.set("");
    dailyInput.set("");
    return true;
  }
  let lastBackup = Date.now();
  function configure(onlyCopies = false) {
    const modelDaily = Number(aiInput() || prefs().modelDaily),
      otherDaily = Number(otherInput() || prefs().otherDaily);
    const copies = Number(copiesInput() || prefs().copies);
    const daily = Number(dailyInput() || prefs().daily);
    const monthly = Number(monthlyInput() || prefs().monthly);
    if (
      !(
        onlyCopies
          ? [copies]
          : [
              copies,
              monthly,
              ...(dailyInput() ? [daily] : []),
              ...(aiInput() ? [modelDaily] : []),
              ...(otherInput() ? [otherDaily] : []),
            ]
      ).every((n) => Number.isSafeInteger(n) && n > 0) ||
      copies > 100
    ) {
      backupStatus.set("请输入正整数，备份份数最多 100");
      return;
    }
    edit(() =>
      Object.assign(
        prefs(),
        onlyCopies
          ? { copies }
          : {
              copies,
              daily,
              monthly,
              modelDaily,
              otherDaily,
            },
      ),
    );
    backupStatus.set("设置已应用，缩减轮换范围不会删除旧文件");
  }
  const archiving = signal(false);
  const lastBackupAt = signal<number | undefined>(undefined);
  const lastBackupLabel = () => {
    const value = lastBackupAt();
    return value ? new Date(value).toLocaleString("zh-CN") : "暂无";
  };
  // Reopenings must reflect moved/deleted copies, not a cached preference.
  const selectedPath = computed(() =>
    dataDir && ready() && settingsOpen() ? folders.path() : "",
  );
  let listing = 0;
  effect(() => {
    const folder = selectedPath(),
      id = ++listing;
    lastBackupAt.set(undefined);
    if (!folder) return;
    void disk
      .archiveEntries(folder)
      .then((rows) => {
        if (listing !== id || folder !== selectedPath()) return;
        const newest = rows.reduce(
          (t, r) => (Number.isFinite(r.time) ? Math.max(t, r.time) : t),
          0,
        );
        lastBackupAt.set(newest || undefined);
      })
      .catch(() => {});
  });
  cleanup(() => {
    listing++;
  });
  async function archive(manual = false, onlyBook?: number) {
    if (!ready() || archiving() || (!manual && (archived === repo.current() || session.untouched())))
      return;
    archiving.set(true);
    try {
      snapshots.prepare();
      const id = repo.current();
      if (!dataDir) throw Error();
      const folder = folders.path(),
        raw = JSON.stringify(data()),
        copies = prefs().copies;
      const key = prefs().archiveDir
        ? "archive.cursor." + prefs().archiveDir
        : "archive.cursor";
      await disk.ensureDirectory(folder);
      const report = await snapshots.write(raw, onlyBook);
      const slot = await rotationSlot(disk,folder,key,copies,false);
      const path = folder + "/inkboat-auto-" + slot + ".json";
      await atomic(path, raw);
      if ((await disk.readText(path)) !== raw) throw Error();
      await disk.storage.setItem(key, String(slot + 1));
      if (folder !== folders.path()) return;
      folders.clear();
      const completed = Date.now();
      listing++;
      lastBackupAt.set(completed);
      // A manual backup from the editor covers only its current work.
      // Leave the due time and pending revision for the rest of the shelf.
      if (onlyBook === undefined || !snapshots.supported) {
        lastBackup = completed;
        if (!report.failed) archived = id;
      }
      backupStatus.set(
        "文件备份 " + (slot + 1) + " · " + new Date().toLocaleString() + snapshots.label(report),
      );
    } catch {
      backupStatus.set(folders.external(prefs().archiveDir) ? "文件备份失败，请检查所选目录、磁盘连接和写入权限" : "文件备份失败");
    } finally {
      archiving.set(false);
    }
  }
  if (dataDir) {
    const timer = setInterval(() => {
      if (
        prefs().autoBackup &&
        Date.now() - lastBackup >= prefs().minutes * disk.minute
      )
        archive();
    }, disk.minute);
    cleanup(() => clearInterval(timer));
  }
  const slotInput = signal("");
  async function readSnapshot(n: number, incremental = false) {
    if (!Number.isInteger(n) || n < 1 || n > 100 || !dataDir) throw Error();
    const folder = folders.path();
    const raw = incremental
      ? await loadIncrement(disk, folder, n - 1)
      : await disk.readText(timedPath(n - 1));
    if (folder !== folders.path()) throw Error();
    return raw;
  }
  async function loadSlot() {
    try {
      buffer.set("");
      const n = Number(slotInput());
      const raw = await readSnapshot(n);
      const copy = decode(raw);
      buffer.set(raw);
      message.set("已读取 " + copy.books.length + " 部作品，点击追加导入恢复");
    } catch {
      message.set("备份编号无效、文件不存在或已损坏");
    }
  }

  const overview = computed(() => activity(data(), false, today()));
  return {
    chapterFiles: snapshots.supported,
    folders,
    month,
    today,
    dates: computed(() => trendDates(today(), range())),
    average: (n: number) => dailyAverage(n, month(), today()),
    isToday: (d: number) =>
      sameMonth(month(), today()) && d === today().getDate(),
    monthLabel: () =>
      sameMonth(month(), today()) ? "本月" : grid().title.split(" · ")[0],
    scope,
    chooseBook,
    toggleScope,
    selectedBook,
    setPlan,
    range,
    selected,
    chooseDay,
    isSelected: (day: number) =>
      day > 0 &&
      chosen().day === day &&
      chosen().month === grid().title.split(" · ")[0],
    aiInput,
    otherInput,
    currentOnly,
    grid,
    shift,
    backupStatus,
    prefs,
    overview,
    progress,
    copiesInput,
    dailyInput,
    monthlyInput,
    configure,
    archive,
    archiving,
    lastBackupAt,
    lastBackupLabel,
    readSnapshot,
    slotInput,
    loadSlot,
    timedPath,
  };
}
