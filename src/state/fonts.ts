import {
  mergeFonts,
  validFont,
  type Face,
  type FontTransfer,
  type FontChoices,
} from "../exchange/fontArchive";
import { computed, signal } from "nsh";
import type { Desktop } from "../persistence/ports";

const presets = [
  { id: "", label: "默认", family: "" },
  { id: "@wenkai", label: "霞鹜文楷", family: "" },
  { id: "@kai", label: "楷体", family: "Kaiti SC" },
  { id: "@song", label: "宋体", family: "Songti SC" },
  { id: "@fang", label: "仿宋", family: "STFangsong" },
  { id: "@hei", label: "黑体", family: "Heiti SC" },
  { id: "@arial", label: "Arial", family: "Arial" },
  { id: "@times", label: "Times", family: "Times New Roman" },
];
const custom = (id: string) => /^[a-f0-9]{64}$/.test(id);
export function createFonts(disk: Desktop) {
  const local = signal(""),
    selected = signal(""),
    imported = signal<Face[]>([]),
    builtin = signal(""),
    family = computed(() => (local() === "@wenkai" ? builtin() : local())),
    message = signal(""),
    busy = signal(false);
  const registered = new Map<string, string>();
  const notice = signal("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const key = "editor.local.font";
  const listKey = "editor.local.fonts";
  const path = (hash: string) => disk.dataDir + "/font-" + hash + ".bin";
  function check(bytes: Uint8Array) {
    if (!bytes.length || bytes.length > 50 * 1024 * 1024) throw Error();
    return disk.fingerprintBytes(bytes);
  }
  async function register(hash: string, bytes: Uint8Array) {
    const previous = registered.get(hash);
    if (previous) return previous;
    const family = (await disk.font(bytes)).family;
    if (!family) throw Error();
    registered.set(hash, family);
    return family;
  }
  async function activate(hash: string) {
    const preset = presets.find((f) => f.id === hash);
    if (preset) return hash === "@wenkai" ? hash : preset.family;
    if (!disk.dataDir || !custom(hash)) throw Error();
    const bytes = await disk.readBytes(path(hash));
    if (check(bytes) !== hash) throw Error();
    return register(hash, bytes);
  }
  async function remember(id: string, label: string, rename = false) {
    const index = imported().findIndex((f) => f.id === id);
    if (index >= 0 && (!rename || imported()[index].label === label)) return;
    const rows = [...imported()];
    rows[index < 0 ? rows.length : index] = {
      id,
      label,
      createdAt: index < 0 ? Date.now() : (rows[index].createdAt ?? 0),
    };
    await disk.storage.setItem(listKey, JSON.stringify(rows));
    imported.set(rows);
  }
  const journal = "editor.local.fonts.pending";
  const safetyKey = (file: string) =>
    "editor.local.fonts.before." + disk.fingerprint(file);
  const current = (): FontChoices => ({
    rows: imported(),
    selected: selected(),
  });
  async function persist(value: FontChoices) {
    await disk.storage.setItem(listKey, JSON.stringify(value.rows));
    if (value.selected) await disk.storage.setItem(key, value.selected);
    else await disk.storage.removeItem(key);
    await disk.storage.removeItem(journal);
  }
  async function recover() {
    const text = await disk.storage.getItem(journal);
    if (!text || !disk.dataDir) return;
    const { hash, value } = JSON.parse(text);
    if (
      (await disk.storage.getItem("library.v1")) === "@file" &&
      disk.fingerprint(
        await disk.readText(disk.dataDir + "/inkboat-library.json"),
      ) === hash
    )
      await persist(value);
    else await disk.storage.removeItem(journal);
  }
  async function load() {
    busy.set(true);
    try {
      await recover();
      // Only the selected file is read and registered. Older installs have
      // the selected hash but no catalogue yet.
      try {
        const rows = JSON.parse((await disk.storage.getItem(listKey)) || "[]");
        if (Array.isArray(rows))
          imported.set(
            rows.filter(
              (row) =>
                typeof row?.id === "string" &&
                custom(row.id) &&
                typeof row.label === "string" &&
                !!row.label,
            ),
          );
      } catch {
        message.set("本机字体列表无法读取");
      }
      const id = await disk.storage.getItem(key);
      if (!id) return;
      const value = await activate(id);
      local.set(value);
      selected.set(id);
      if (custom(id)) {
        try {
          await remember(id, value);
        } catch {
          message.set("本机字体已加载，未能更新字体列表");
        }
      }
    } catch {
      message.set("本机字体无法加载，已回退系统字体");
    } finally {
      busy.set(false);
    }
  }
  async function pickImport() {
    if (busy()) return null;
    if (!disk.dataDir) {
      message.set("无文件目录，无法保留本机字体");
      return null;
    }
    message.set("");
    busy.set(true);
    try {
      const selected = await disk.pick(50 * 1024 * 1024);
      if (selected && !selected.file)
        message.set("字体大小超过 50 MB 或文件不可读");
      if (!selected?.file) return null;
      return {
        name: selected.name,
        size: selected.file.size ?? 0,
        file: selected.file,
      };
    } catch {
      message.set("字体文件无法读取");
      return null;
    } finally {
      busy.set(false);
    }
  }
  async function importFile(
    selection: NonNullable<Awaited<ReturnType<typeof pickImport>>>,
    name?: string,
  ) {
    if (busy() || !disk.dataDir) return;
    busy.set(true);
    try {
      if (
        !/\.(ttf|otf)$/i.test(selection.name) ||
        !selection.size ||
        selection.size > 50 * 1024 * 1024
      )
        throw Error();
      const label = name?.trim();
      if (name !== undefined && (!label || label.length > 40)) {
        message.set("字体名称须为 1 至 40 个字符");
        return;
      }
      const data = await selection.file.arrayBuffer();
      const signature =
        data.byteLength >= 12 ? new DataView(data).getUint32(0) : 0;
      if (![0x00010000, 0x4f54544f, 0x74727565].includes(signature)) {
        message.set("文件不是有效的 TTF 或 OTF 字体");
        return;
      }
      const bytes = new Uint8Array(data),
        hash = check(bytes);
      const existing = imported().find((row) => row.id === hash);
      const family = await register(hash, bytes);
      // Re-import can repair a missing or damaged local copy.
      let intact = false;
      if (existing) {
        try {
          intact = check(await disk.readBytes(path(hash))) === hash;
        } catch {}
      }
      if (!intact) {
        await disk.atomic(path(hash), bytes);
        if (check(await disk.readBytes(path(hash))) !== hash) throw Error();
      }
      await remember(hash, label || family, !!label);
      message.set(
        !existing
          ? "字体已导入"
          : label && label !== existing.label
            ? "字体名称已更新"
            : "该字体已导入",
      );
      return hash;
    } catch {
      message.set("字体导入失败，请检查格式、50 MB 限制及磁盘空间");
    } finally {
      busy.set(false);
    }
  }
  async function applyImport(
    file: Parameters<typeof importFile>[0],
    name: string,
  ) {
    const id = await importFile(file, name);
    if (!id) return false;
    const result = message();
    if (selected() !== id && !(await select(id))) return false;
    message.set(result);
    notice.set(result);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => notice.set(""), 2500);
    return true;
  }
  // Preview only registered families. Browsing options must not load files
  // or change the active manuscript font.
  function previewFamily(id: string) {
    if (id === "@wenkai") return builtin() || undefined;
    return presets.find((face) => face.id === id)?.family || registered.get(id);
  }
  const choices = computed(() => [...presets, ...imported()]);
  const label = computed(
    () =>
      choices().find((f) => f.id === selected())?.label || family() || "默认",
  );
  async function select(id: string) {
    if (busy()) return false;
    busy.set(true);
    try {
      const value = await activate(id);
      if (id) await disk.storage.setItem(key, id);
      else await disk.storage.removeItem(key);
      local.set(value);
      selected.set(id);
      message.set(
        value ? "已切换" + label() : "已切换系统字体，保留本地字体文件",
      );
      return true;
    } catch {
      message.set("切换失败");
      return false;
    } finally {
      busy.set(false);
    }
  }
  const ready = load();
  async function snapshot(): Promise<FontTransfer> {
    await ready;
    if (busy()) throw Error("字体仍在加载，请稍后重试");
    const state = current();
    const result: FontTransfer = {
      rows: [],
      bytes: {},
      selected: state.selected,
      skipped: 0,
    };
    let size = 0;
    for (const row of state.rows) {
      let bytes: Uint8Array;
      try {
        bytes = await disk.readBytes(path(row.id));
        if (!validFont(bytes) || check(bytes) !== row.id) throw Error();
      } catch {
        result.skipped++;
        if (result.selected === row.id) result.selected = "";
        continue;
      }
      size += bytes.length;
      if (size > 128 * 1024 * 1024) throw Error("字体总大小超过 128 MiB");
      result.rows.push(row);
      result.bytes[row.id] = bytes;
    }
    return result;
  }
  async function previous(file: string): Promise<FontTransfer | undefined> {
    const raw = await disk.storage.getItem(safetyKey(file));
    if (!raw) return;
    const old: FontChoices = JSON.parse(raw);
    return { ...old, bytes: {}, skipped: 0 };
  }
  // File names are derived exclusively from verified hashes. A failed
  // library commit can leave an unlisted cache file, never a selected font.
  async function prepare(
    incoming: FontTransfer,
    replace: boolean,
    raw: string,
    safety: string,
  ) {
    await ready;
    if (busy()) throw Error("字体仍在加载，请稍后重试");
    busy.set(true);
    try {
      const before = current(),
        after = mergeFonts(before, incoming, replace);
      if (safety)
        await disk.storage.setItem(safetyKey(safety), JSON.stringify(before));
      for (const row of incoming.rows) {
        if (!custom(row.id)) throw Error();
        const file = path(row.id);
        const bytes = incoming.bytes[row.id] ?? (await disk.readBytes(file));
        if (!validFont(bytes) || check(bytes) !== row.id) throw Error();
        await register(row.id, bytes);
        let intact = false;
        try {
          intact = check(await disk.readBytes(file)) === row.id;
        } catch {}
        if (!intact) {
          await disk.atomic(file, bytes);
          if (check(await disk.readBytes(file)) !== row.id) throw Error();
        }
      }
      const family =
        after.selected === before.selected
          ? local()
          : await activate(after.selected);
      const changed = JSON.stringify(before) !== JSON.stringify(after);
      if (changed)
        await disk.storage.setItem(
          journal,
          JSON.stringify({ hash: disk.fingerprint(raw), value: after }),
        );
      return async (committed: boolean) => {
        try {
          if (!changed) return true;
          if (!committed) {
            await disk.storage.removeItem(journal);
            return true;
          }
          imported.set(after.rows);
          selected.set(after.selected);
          local.set(family);
          await persist(after);
          return true;
        } catch {
          return false;
        } finally {
          busy.set(false);
        }
      };
    } catch {
      busy.set(false);
      throw Error("字体恢复失败，请检查字体格式、磁盘和本机字体文件");
    }
  }
  return {
    ready,
    snapshot,
    previous,
    prepare,
    imported,
    pickImport,
    importFile,
    family,
    choices,
    previewFamily,
    selected,
    label,
    select,
    builtin,
    message,
    busy,
    applyImport,
    notice,
    reset: () => select(""),
    wenkai: () => select("@wenkai"),
  };
}
