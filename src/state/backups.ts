import { createFolders } from "./folders";
import { signal, computed, cleanup } from "nsh";
import { activity, monthGrid } from "../core/calendar";
import { decode } from "../core/library";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createBackups(
  session: Session,
  { buffer, message }: Navigation,
  disk: Desktop,
) {
  const { ready, data, edit, repo } = session;
  const folders = createFolders(disk, session);
  const { dataDir, atomic } = disk;
  let archived = 0;
  const month = signal(new Date()),
    currentOnly = signal(false);
  const grid = computed<ReturnType<typeof monthGrid>>(() =>
    monthGrid(data(), month(), currentOnly()),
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
      (g.totals[d - 1] - g.models[d - 1]) +
      " · 模型采纳 " +
      g.models[d - 1]
    );
  }
  const progress = computed<ReturnType<typeof activity>>(() =>
    activity(data(), currentOnly(), today(), range()),
  );
  const aiInput = signal(""),
    otherInput = signal("");
  const copiesInput = signal(""),
    dailyInput = signal(""),
    monthlyInput = signal("");
  let lastBackup = Date.now();
  function configure(onlyCopies = false) {
    const modelDaily = Number(aiInput() || prefs().modelDaily),
      otherDaily = Number(otherInput() || prefs().otherDaily);
    const copies = Number(copiesInput() || prefs().copies);
    const daily = Number(dailyInput() || prefs().daily);
    const monthly = Number(monthlyInput() || prefs().monthly);
    if (
      !(onlyCopies?[copies]:[copies, daily, monthly, modelDaily, otherDaily]).every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      copies > 100
    ) {
      backupStatus.set("请输入正整数，备份份数最多 100");
      return;
    }
    edit(() =>
      Object.assign(prefs(), onlyCopies?{copies}:{
        copies,
        daily,
        monthly,
        modelDaily,
        otherDaily,
      }),
    );
    backupStatus.set("设置已应用，缩减轮换范围不会删除旧文件");
  }
  let saving = false;
  async function archive(manual = false) {
    if (!ready() || saving || (!manual && archived === repo.current())) return;
    saving = true;
    const id = repo.current();
    try {
      if (!dataDir) throw Error();
      const folder = folders.path(),
        raw = JSON.stringify(data()),
        copies = prefs().copies;
      const key = prefs().archiveDir
        ? "archive.cursor." + prefs().archiveDir
        : "archive.cursor";
      await disk.ensureDirectory(folder);
      const cursor = Number((await disk.storage.getItem(key)) ?? 0);
      const slot =
        Number.isSafeInteger(cursor) && cursor >= 0 ? cursor % copies : 0;
      const path = folder + "/inkboat-auto-" + slot + ".json";
      await atomic(path, raw);
      if ((await disk.readText(path)) !== raw) throw Error();
      await disk.storage.setItem(key, String(slot + 1));
      if (folder !== folders.path()) return;
      folders.clear();
      lastBackup = Date.now();
      archived = id;
      backupStatus.set(
        "文件备份 " + (slot + 1) + " · " + new Date().toLocaleString(),
      );
    } catch {
      backupStatus.set("文件备份失败");
    } finally {
      saving = false;
    }
  }
  if (dataDir) {
    const timer = setInterval(() => {
      if (Date.now() - lastBackup >= prefs().minutes * disk.minute) archive();
    }, disk.minute);
    cleanup(() => clearInterval(timer));
  }
  const slotInput = signal("");
  async function loadSlot() {
    try {
      buffer.set("");
      const n = Number(slotInput());
      if (!Number.isInteger(n) || n < 1 || n > 100 || !dataDir) throw Error();
      const path = timedPath(n - 1);
      const raw = await disk.readText(path);
      if (path !== timedPath(n - 1)) throw Error();
      const copy = decode(raw);
      buffer.set(raw);
      message.set("已读取 " + copy.books.length + " 部作品，点击追加导入恢复");
    } catch {
      message.set("备份编号无效、文件不存在或已损坏");
    }
  }

  return {
    folders,
    month,
    monthLabel:()=>month().getFullYear()===today().getFullYear()&&month().getMonth()===today().getMonth()?"本月":grid().title.split(" · ")[0],
    range,
    selected,
    chooseDay,
    aiInput,
    otherInput,
    currentOnly,
    grid,
    shift,
    backupStatus,
    prefs,
    overview: () => activity(data(), false, today()),
    progress,
    copiesInput,
    dailyInput,
    monthlyInput,
    configure,
    archive,
    slotInput,
    loadSlot,
    timedPath,
  };
}
