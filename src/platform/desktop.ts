import {ensureDirectory,archiveEntries} from "./archives";
import {onClosing} from "./closing";
import { pane } from "./panes";
import { rankFiles, removeRank } from "./cache";
import { speak } from "./speech";
import { createHash } from "crypto";
import process from "process";
import { readFile, writeFile, rename, mkdir } from "fs/promises";
import {
  Picker,
  registerFont,
  Storage,
  setFontScale,
  setColorScheme,
} from "nsh";
import { currentWindow, revealPath } from "nsh/desktop";
import type { Desktop } from "../persistence/ports";
export const desktop: Desktop = {
  ensureDirectory,archiveEntries,
  onClosing,
  pane,
  font: registerFont,
  rankFiles,
  removeRank,
  speak,
  fingerprint: (raw) => createHash("sha256").update(raw).digest("hex"),
  dataDir: process.dataDir,
  storage: Storage,
  scale: setFontScale,
  scheme: setColorScheme,
  window: () => {
    const win = currentWindow();
    return {
      close: () => win.close(),
      mode: () => win.state()?.mode ?? "normal",
      set: (mode) => win.setMode(mode),
    };
  },
  minute: 60000,
  readText: (path) => readFile(path, "utf8"),
  readBytes: (path) => readFile(path),
  pick: async () => (await Picker.pickFiles())[0],
  reveal: revealPath,
  async atomic(path, raw) {
    if (!process.dataDir) throw Error("缺少应用目录");
    await mkdir(process.dataDir, { recursive: true });
    await writeFile(path + ".tmp", raw);
    await rename(path + ".tmp", path);
  },
  async query(path, sql) {
    const out = await process.run("/usr/bin/sqlite3", [
      "-init",
      "/dev/null",
      "-safe",
      "-readonly",
      "-json",
      path,
      "PRAGMA trusted_schema=OFF;" + sql,
    ]);
    if (out.code !== 0) throw Error("旧库查询失败");
    return JSON.parse(out.stdout.trim() || "[]");
  },
};
