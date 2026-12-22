import { desktop } from "../src/platform/desktop";
import { start } from "../src/entry/start";
const storage = desktop.storage;
const token = "af".repeat(16);
desktop.dataDir = "/合成测试";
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
desktop.backupFolder = {
  choose: async () => ((await storage.getItem("mock.cancel")) ? "" : token),
  label: (id) => (id === token ? "/模拟选取/砚舟备份" : ""),
  prepare: async (id) => {
    if (id !== token || (await storage.getItem("mock.offline"))) throw Error();
    await storage.setItem("mock.prepared", id);
  },
  read: async (id, name) => desktop.readText(id + "/" + name),
  write: async (id, name, text) => {
    if (
      id !== (await storage.getItem("mock.prepared")) ||
      (await storage.getItem("mock.offline"))
    )
      throw Error();
    await storage.setItem(id + "/" + name, text);
  },
  entries: async (id) => {
    const rows = [];
    for (const kind of ["auto", "inc"])
      for (let i = 0; i < 3; i++) {
        const body = await storage.getItem(
          id + "/inkboat-" + kind + "-" + i + ".json",
        );
        if (body)
          rows.push({
            slot: i + 1,
            incremental: kind === "inc",
            time: 1700000000000 + i,
            size: body.length,
          });
      }
    return JSON.stringify(rows);
  },
  reveal: async (id) => storage.setItem("mock.reveal", id),
};
start(undefined, "desktop");
