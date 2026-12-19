import { signal, computed, cleanup } from "nsh";
import { activity, monthGrid } from "../core/calendar";
import { decode } from "../core/library";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createBackups(
  { ready, data, edit, repo }: Session,
  { buffer, message }: Navigation,
  disk: Desktop,
) {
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
    dataDir + "/inkboat-auto-" + slot + ".json";
  const backupStatus = signal("");
  const prefs = () => data().preferences;
  const progress = computed<ReturnType<typeof activity>>(() =>
    activity(data(), currentOnly()),
  );
  const copiesInput = signal(""),
    dailyInput = signal(""),
    monthlyInput = signal("");
  let lastBackup = Date.now();
  function configure() {
    const copies = Number(copiesInput() || prefs().copies);
    const daily = Number(dailyInput() || prefs().daily);
    const monthly = Number(monthlyInput() || prefs().monthly);
    if (
      ![copies, daily, monthly].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      copies > 100
    ) {
      backupStatus.set("请输入正整数，备份份数最多 100");
      return;
    }
    edit(() => Object.assign(prefs(), { copies, daily, monthly }));
    backupStatus.set("设置已应用，缩减轮换范围不会删除旧文件");
  }
  let saving = false;
  async function archive(manual = false) {
    if (!ready() || saving || (!manual && archived === repo.current())) return;
    saving = true;
    const id = repo.current();
    try {
      if (!dataDir) throw Error();
      const cursor = Number(
        (await disk.storage.getItem("archive.cursor")) ?? 0,
      );
      const slot =
        Number.isSafeInteger(cursor) && cursor >= 0
          ? cursor % prefs().copies
          : 0;
      await atomic(timedPath(slot), JSON.stringify(data()));
      await disk.storage.setItem("archive.cursor", String(slot + 1));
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
      const raw = await disk.readText(timedPath(n - 1));
      const copy = decode(raw);
      buffer.set(raw);
      message.set("已读取 " + copy.books.length + " 部作品，点击追加导入恢复");
    } catch {
      message.set("备份编号无效、文件不存在或已损坏");
    }
  }

  return {
    month,
    currentOnly,
    grid,
    shift,
    backupStatus,
    prefs,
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
