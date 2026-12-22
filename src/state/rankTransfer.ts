import { rankSettingsKey as extraKey } from "./rankSchedule";
import { rankingBoards } from "../core/rankingCatalog.ts";
import { readHistory } from "../core/rankHistory.ts";
import type { Desktop } from "../persistence/ports";
import {
  rankFile,
  readRanks,
  writeRanks,
  type RankBundle,
} from "../exchange/rankArchive.ts";

const modeKey = "ranks.mode.v1";
export function rankTransfer(
  disk: Desktop,
  sync: () => Promise<void>,
  changed: (mode: "off" | "manual" | "auto") => void,
) {
  const { storage, dataDir } = disk;
  const path = (file: string) => dataDir + "/" + file;
  async function inspect() {
    await sync();
    const bundle: RankBundle = {
      histories: new Map(),
      count: 0,
      skipped: 0,
    };
    const old = new Map<string, string>();
    const mode = await storage.getItem(modeKey),
      extra = await storage.getItem(extraKey);
    if (mode === "auto" || mode === "manual" || mode === "off" || extra)
      bundle.settings = {
        ...JSON.parse(extra || "{}"),
        mode: mode === "off" || mode === "auto" ? mode : "manual",
      };
    const files = new Map(
      (dataDir ? await disk.rankFiles() : []).map((f) => [f.name, f]),
    );
    for (const b of rankingBoards) {
      if (!files.has(b.file)) continue;
      const raw = await disk.readText(path(b.file));
      old.set(b.file, raw);
      const list = readHistory(raw);
      bundle.histories.set(b.id, list);
      bundle.count += list.length;
    }
    return { bundle, old, files, mode, extra };
  }
  const snapshot = async () => (await inspect()).bundle;
  const previousKey = (s: string) => "ranks.before." + disk.fingerprint(s);
  async function remember(s: string) {
    const bundle = await snapshot();
    const files: Record<string, Uint8Array> = {};
    writeRanks(files, bundle);
    const raw = new TextDecoder().decode(files[rankFile]);
    await storage.setItem(previousKey(s), raw);
    if ((await storage.getItem(previousKey(s))) !== raw)
      throw Error("榜单快照校验失败");
  }
  async function previous(s: string) {
    const raw = await storage.getItem(previousKey(s));
    if (raw === null) return;
    return readRanks({ [rankFile]: new TextEncoder().encode(raw) });
  }
  async function restore(incoming: RankBundle, replace: boolean) {
    if (!dataDir) throw Error("无法写入本机榜单");
    const { bundle, old, files, mode, extra } = await inspect();
    const undo: Array<() => Promise<void>> = [];
    let accepted = 0,
      kept = 0;
    const applyMode = replace || (mode === null && extra === null);
    const setting = applyMode ? incoming.settings : bundle.settings;
    async function put(k: string, v: string | null) {
      if (v === null) await storage.removeItem(k);
      else await storage.setItem(k, v);
      if ((await storage.getItem(k)) !== v) throw Error("榜单偏好写入失败");
    }
    try {
      for (const b of rankingBoards) {
        const before = old.get(b.file),
          incomingList = incoming.histories.get(b.id) ?? [];
        if (!incomingList.length && (!replace || before === undefined))
          continue;
        const list = replace ? [] : [...(bundle.histories.get(b.id) ?? [])];
        const local = new Set(list.map((s) => s.day));
        for (const item of incomingList) {
          if (local.has(item.day)) kept++;
          else list.push(item);
        }
        list.sort((a, b) => b.day.localeCompare(a.day));
        accepted += list.filter((s) => !local.has(s.day)).length;
        const raw = list.length ? JSON.stringify(list) : undefined;
        if (raw === before) continue;
        const file = path(b.file);
        const current = async () =>
          (await disk.rankFiles()).find((f) => f.name === b.file);
        const read = async () =>
          (await current()) ? disk.readText(file) : undefined;
        if ((await read()) !== before) throw Error("榜单缓存已变化");
        undo.push(async () => {
          if ((await read()) !== raw) return;
          if (before !== undefined) await disk.atomic(file, before);
          else {
            const entry = await current();
            if (entry) await disk.removeRank(entry);
          }
        });
        if (raw === undefined) await disk.removeRank(files.get(b.file)!);
        else await disk.atomic(file, raw);
        if ((await read()) !== raw) throw Error("榜单写入失败");
      }
      if (applyMode) {
        undo.push(
          () => put(extraKey, extra),
          () => put(modeKey, mode),
        );
        await put(extraKey, setting ? JSON.stringify(setting) : null);
        await put(modeKey, setting?.mode ?? null);
      }
      changed(setting?.mode ?? "manual");
      return { accepted, kept };
    } catch (e) {
      for (const fn of undo.reverse()) await fn().catch(() => {});
      throw e;
    }
  }
  return { snapshot, remember, previous, restore };
}
