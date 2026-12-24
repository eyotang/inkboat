import { savePreferences, rolledBack } from "../../src/state/modelPreference";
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

test("同一供应商的模型独立授权，临时密钥和其他供应商不能复用", async () => {
  const d = device();
  const a = "[远程:deepseek] a", b = "[远程:deepseek] b";
  const first = createRemote(d.open().credentials);
  first.remember(a, "only-this-session");
  expect(first.connectionKey(b, true)).toBe(undefined);
  await first.saveKey(a, "saved-token");
  expect(first.connectionKey(b, true)).toBe("saved-token");
  expect(first.connectionKey("[远程:openai] b", true)).toBe(undefined);
  await first.saveKey(b, "second-token");
  expect(first.connectionKey("[远程:deepseek] c", true)).toBe(undefined);
  await first.forget(a);
  const second = createRemote(d.open().credentials);
  await second.restore();
  expect(second.connectionKey(a, false)).toBe(undefined);
  expect(second.connectionKey(b, false)).toBe("second-token");
});

test("批量写入失败恢复 SQLite 密钥，重试成功后两项可独立使用", async () => {
  const d = device();
  const db = d.open();
  const remote = createRemote(db.credentials);
  const codes = ["[远程:openai] a", "[远程:openai] b"];
  const token = "batch-test-token";
  const edits = remote.prepareKeys(codes, token);
  const failed = await savePreferences(db.storage, [
    ...edits,
    {
      ...edits[0],
      store: {
        ...db.storage,
        async setItem() { throw Error("模拟写入失败"); },
      },
      key: "model.local.profiles.v1",
      next: "[]",
    },
  ]);
  expect(failed).toBe(rolledBack);
  expect(remote.remembered().length).toBe(0);
  for (const code of codes) {
    expect(await db.credentials.getItem(code)).toBe(null);
    expect(await db.storage.getItem(code)).toBe(null);
  }
  expect(await savePreferences(db.storage, edits)).toBe("");
  const next = createRemote(d.open().credentials);
  await next.restore();
  await next.forget(codes[0]);
  expect(next.connectionKey(codes[0], false)).toBe(undefined);
  expect(next.connectionKey(codes[1], false)).toBe(token);
});

test("模型目录随 SQLite 恢复，未登记的模型和其他供应商不能借用授权", async () => {
  const db = device();
  const first = createRemote(db.open().credentials);
  const code = "[远程:openai] primary", alt = "[远程:openai] another";
  await first.saveKey(code, "fixture-saved");
  await first.refreshCatalog(code, ["primary", "another", "another"], "fixture-saved");
  const r = createRemote(db.open().credentials);
  r.catalog.bind((id) => id === code && r.remembered().includes(id));
  await r.restore();
  expect(r.catalog.sources().size).toBe(2);
  expect(await r.diagnostic(alt, "")).toBe("fixture-saved");
  for (const unknown of ["[远程:deepseek] another", "[远程:openai] hidden"]) {
    expect(await r.diagnostic(unknown, "").catch(() => "denied")).toBe("denied");
  }
  const pending = r.authorize(alt, "{}");
  expect(r.pending()?.saved).toBe(true);
  r.pending()?.send("", false);
  expect(await pending).toBe("fixture-saved");
  await r.forget(code);
  expect(r.catalog.sources().size).toBe(0);
});

test("拆书批次仅授权当前模型和请求数，变更密钥或材料后拒绝发送", async () => {
  const r = createRemote(device().open().credentials);
  const code = "[远程:deepseek] sample", other = "[远程:deepseek] second";
  r.remember(code,"session-only");
  expect(r.canApproveStudy(code)).toBe(false);
  await r.saveKey(code, "saved-test-token");
  expect(r.canApproveStudy(other)).toBe(false);
  const grant = r.approveStudy(code,1)!;
  const send = (id:string, approval:object, verify=()=>{}) =>
    r.authorize(id,"{}",null,undefined,undefined,{label:"示例",approval,verify}).catch(()=>"blocked");
  expect(await send(other,grant)).toBe("blocked");
  expect(await send(code,grant)).toBe("saved-test-token");
  expect(await send(code,grant)).toBe("blocked");
  expect(await send(code,r.approveStudy(code,1)!,()=>{throw Error("稿件已变")})).toBe("blocked");
  const stale = r.approveStudy(code,1)!;
  await r.saveKey(code,"new-test-token");
  expect(await send(code,stale)).toBe("blocked");
  expect(r.pending()).toBe(null);
});
