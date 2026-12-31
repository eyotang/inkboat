import { checkAudio } from "../core/sparkAudio";
import {scanStudy} from "./studyScan";
import { desktopConfig } from "./configFile";
import { migratePromptFolder } from "./promptFolder";
import { ensureDirectory, archiveEntries } from "./archives";
import { onClosing } from "./closing";
import { openRankBook } from "./rankBook";
import { pane } from "./panes";
import { rankFiles, removeRank } from "./cache";
import { measureDirectory } from "../persistence/space";
import { speak, playSpeech } from "./speech";
import { createHash } from "crypto";
import process from "process";
import { readFile, lstat, readdir, unlink } from "fs/promises";
import { atomic, buildDatabase } from "./streamFile";
import { writeSpark } from "./sparkFile";
import { comparePromptFile, promptExtras, comparePromptExtra } from "./promptDocument";
import {
  Image,
  platform,
  Picker,
  registerFont,
  Storage,
  setFontScale,
  setColorScheme,
} from "nsh";
import { currentWindow, revealPath } from "nsh/desktop";
import type { Desktop } from "../persistence/ports";
export const desktop: Desktop = {
  writeSpark,
  scanStudy,
  voiceCheck: platform.os === "linux" ? async (format) => {
    if (!desktop.memorySpeech) return "此 Linux 入口缺少内存播放桥，请改用带 inkboat-voice 的桌面包";
    return checkAudio(format, async element => {
      const result = await process.run("/usr/bin/gst-inspect-1.0", [element], { timeoutMs: 1200 });
      if (result.signal || (result.code !== 0 && result.code !== 1 && result.code !== 255)) throw Error();
      return result.code === 0;
    });
  } : undefined,
  promptExtras, comparePromptExtra,
  comparePromptFile,
  async removePiFile(id, expected) {
    if (
      !process.dataDir ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
    )
      throw Error();
    const base = process.dataDir + "/pi-agent";
    const file = base + "/sessions/" + id + ".jsonl";
    if (
      !(await lstat(base)).isDirectory() ||
      !(await lstat(base + "/sessions")).isDirectory() ||
      !(await lstat(file)).isFile() ||
      (await readFile(file, "utf8")) !== expected
    )
      throw Error("会话已变化");
    await unlink(file);
  },
  async ensureDirectory(path) {
    if (process.dataDir && path === process.dataDir + "/砚舟提示词")
      await migratePromptFolder(process.dataDir);
    await ensureDirectory(path);
  },
  archiveEntries,
  onClosing,
  openRankBook,
  pane,
  imageSize: (source) => Image.getSize(source),
  font: registerFont,
  rankFiles,
  measureDirectory: () => measureDirectory(process.dataDir, readdir, lstat),
  removeRank,
  speak,
  async listVoices() {
    const out = await process.run("/usr/bin/say", ["-v", "?"]);
    if (out.code !== 0) throw Error("无法读取本机语音");
    return out.stdout.split("\n").flatMap((row) => {
      const match = row.match(/^(.+?)\s+zh_CN\s+/);
      if (!match) return [];
      return [match[1].startsWith("Tingting") ? "Tingting" : match[1]];
    });
  },
  playSpeech: (audio, rate, volume, progress) => {
    // GTK treats a data URI as a local filename. Fail closed in source-only hosts.
    if (platform.os === "linux" && !desktop.memorySpeech)
      return { done: Promise.resolve(false), stop() {} };
    return playSpeech(audio, rate, volume, progress, desktop.memorySpeech);
  },
  fingerprint: (raw) => createHash("sha256").update(raw).digest("hex"),
  fingerprintBytes: (raw) => createHash("sha256").update(raw).digest("hex"),
  dataDir: process.dataDir,
  ...(process.dataDir ? desktopConfig(process.dataDir) : { storage: Storage }),
  scale: setFontScale,
  scheme: setColorScheme,
  window: () => {
    const win = currentWindow();
    return {
      contentWidth: () => win.state()?.contentBounds?.size.width,
      close: () => win.close(),
      mode: () => win.state()?.mode ?? "normal",
      set: (mode) => win.setMode(mode),
    };
  },
  minute: 60000,
  readText: (path) => readFile(path, "utf8"),
  readBytes: (path) => readFile(path),
  async droppedSize(path) {
    const stat = await lstat(path);
    if (!stat.isFile()) throw Error("请选择常规文件");
    return stat.size;
  },
  pick: async (maxSize) => (await Picker.pickFiles({ maxSize }))[0],
  reveal: revealPath,
  atomic,
  buildDatabase,
  pickSkillFolder: () => Picker.pickFolder({ maxSize: 2 * 1024 * 1024 }),
  pickDatabaseFolder: () => Picker.pickFolder({ maxSize: 64 * 1024 * 1024 }),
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
