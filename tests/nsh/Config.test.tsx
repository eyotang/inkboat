import { createRemote } from "../../src/state/remote";
import { expect, test } from "nsh/test";
import {
  configDatabase,
  type ConfigFile,
} from "../../src/platform/configDatabase";
import { initial, defaults } from "../../src/core/library";
import { createRepository } from "../../src/persistence/repository";
import { sqlite } from "../../vendor/sqlite.mjs";

function device() {
  let bytes: Uint8Array | undefined;
  let fail = false;
  const file: ConfigFile = {
    async read() {
      return bytes?.slice();
    },
    async write(value) {
      if (fail) throw Error("磁盘已满");
      bytes = value.slice();
    },
    async lock() {
      return async () => {};
    },
  };
  return {
    open: () => configDatabase(file),
    bytes: () => bytes!,
    fail: () => {
      fail = true;
    },
  };
}

test("配置以 SQLite 二进制记录保存，重开、跨窗口更新和忘记密钥", async () => {
  const d = device();
  const a = d.open(),
    b = d.open();
  const key = "model.local.profiles.v1";
  const profiles = JSON.stringify([{ name: "砚舟", enabled: true, wait: 30 }]);
  await Promise.all([
    a.storage.setItem(key, profiles),
    a.credentials.setItem("模型", "synthetic-test-token"),
  ]);
  await b.storage.setItem("theme", "墨蓝");
  expect(await a.storage.getItem("theme")).toBe("墨蓝");
  expect(await b.storage.getItem(key)).toBe(profiles);
  expect(await b.storage.getItem("模型")).toBe(null);
  expect(await b.credentials.getItem("模型")).toBe("synthetic-test-token");
  const SQL = await sqlite();
  const db = new SQL.Database(d.bytes());
  expect(db.exec("PRAGMA integrity_check")[0].values[0][0]).toBe("ok");
  expect(db.exec("SELECT typeof(value) FROM settings")[0].values[0][0]).toBe(
    "blob",
  );
  db.close();
  expect(new TextDecoder().decode(d.bytes()).includes(profiles)).toBe(false);
  await b.credentials.removeItem("模型");
  expect(await d.open().credentials.getItem("模型")).toBe(null);
  d.fail();
  let failed = false;
  try {
    await a.storage.setItem("theme", "松绿");
  } catch {
    failed = true;
  }
  expect(failed).toBe(true);
  expect(await a.storage.getItem("theme")).toBe("墨蓝");
});

test("舍弃旧书库偏好，保留作品，新偏好仅从 SQLite 恢复", async () => {
  const d = device();
  const old = initial();
  old.books[0].name = "江潮";
  old.preferences.daily = 7654;
  const files = new Map<string, string>();
  for (const name of ["inkboat-library", "inkboat-recovery"])
    files.set("/data/" + name + ".json", JSON.stringify(old));
  const open = () =>
    createRepository(
      {
        dataDir: "/data",
        ...d.open(),
        fingerprint: (value) => String(value.length),
        fingerprintBytes: (value) => String(value.length),
        async readBytes() {
          throw Error();
        },
        async readText(path) {
          return files.get(path)!;
        },
        async atomic(path, raw) {
          files.set(path, String(raw));
        },
      },
      () => {},
    );
  const repo = open();
  const { data } = await repo.load();
  expect(data.books[0].name).toBe("江潮");
  expect(data.preferences.daily).toBe(defaults.daily);
  data.preferences.daily = 3456;
  repo.save(data);
  expect((await repo.drain()).copy).toBe("saved");
  const path = await repo.snapshot(data);
  expect((await repo.readSnapshot(path)).preferences.daily).toBe(3456);
  for (const raw of files.values())
    expect(JSON.parse(raw).preferences).toBe(undefined);
  expect((await open().load()).data.preferences.daily).toBe(3456);
});

test("模型配置中保存的密钥重启后可用，临时密钥不持久化", async () => {
  const d = device();
  const code = "[远程:deepseek] test";
  const first = createRemote(d.open().credentials);
  first.remember(code, "session-only");
  expect(await d.open().credentials.getItem(code)).toBe(null);
  await first.saveKey(code, "synthetic-saved");
  const second = createRemote(d.open().credentials);
  await second.restore();
  expect(second.remembered().includes(code)).toBe(true);
  await second.forget(code);
  const third = createRemote(d.open().credentials);
  await third.restore();
  expect(third.remembered().length).toBe(0);
});
