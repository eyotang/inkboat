import { desktop } from "../src/platform/desktop";
import { start } from "../src/entry/start";
const storage = desktop.storage;
const started = Date.now();
desktop.dataDir = "/模拟";
desktop.minute = 35;
desktop.atomic = async (path, raw) => {
  if (typeof raw !== "string") throw Error();
  await storage.setItem(path, raw);
};
desktop.readText = async (path) => {
  const raw = await storage.getItem(path);
  if (raw === null) throw Object.assign(Error(), { code: "ENOENT" });
  return raw;
};
desktop.ensureDirectory = async () => {};
desktop.archiveEntries = async () => [];
desktop.saveChapterSnapshots = async (folder, batch, copies) => {
  const n = Number((await storage.getItem("probe.n")) || 0) + 1;
  await storage.setItem(
    "probe." + n,
    JSON.stringify({
      folder,
      batch: JSON.parse(batch),
      copies,
      elapsed: Date.now() - started,
    }),
  );
  await storage.setItem("probe.n", String(n));
  if (await storage.getItem("probe.throw")) throw Error("磁盘失败");
  return JSON.stringify({ chapters: 1, references: 0, failed: 0 });
};
start(undefined, "desktop");
