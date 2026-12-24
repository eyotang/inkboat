import { createHash } from "crypto";
import { sqlite, encode, decode, type Database } from "../../vendor/sqlite.mjs";
import type { StoragePort } from "../persistence/ports";

export interface ConfigFile {
  read(): Promise<Uint8Array | undefined>;
  write(bytes: Uint8Array): Promise<void>;
  lock(): Promise<() => Promise<void>>;
}

// The application ports exchange strings. Persist structured values as
// MessagePack and preserve literal text (including whitespace) byte for byte.
function pack(value: string) {
  if (value.startsWith("{") || value.startsWith("[")) {
    try {
      const structured = JSON.parse(value);
      if (JSON.stringify(structured) === value) return encode(structured);
    } catch {}
  }
  return encode(value);
}
function unpack(bytes: Uint8Array) {
  const value = decode(bytes);
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function configDatabase(file: ConfigFile) {
  let tail = Promise.resolve();
  let current: Database | undefined;
  let snapshot: string | undefined;
  const digest = (bytes: Uint8Array) =>
    createHash("sha256").update(bytes).digest("hex");

  // NSH exposes whole-file I/O. Serialize mutations across windows, reopen
  // on external changes and publish each new SQLite image by atomic rename.
  async function open() {
    const bytes = await file.read();
    const version = bytes && digest(bytes);
    if (current && version === snapshot) return current;
    const SQL = await sqlite();
    if (bytes && bytes.length < 100) throw Error("配置数据库不完整");
    const db = new SQL.Database(bytes);
    try {
      if (!bytes) {
        db.run(
          "CREATE TABLE settings (key TEXT PRIMARY KEY, value BLOB NOT NULL) WITHOUT ROWID",
        );
        db.run(
          "CREATE TABLE credentials (key TEXT PRIMARY KEY, value BLOB NOT NULL) WITHOUT ROWID",
        );
      } else {
        db.exec(
          "SELECT key,value FROM settings UNION ALL SELECT key,value FROM credentials LIMIT 0",
        );
      }
    } catch (error) {
      db.close();
      throw error;
    }
    current?.close();
    current = db;
    snapshot = version;
    return db;
  }
  function run<T>(write: boolean, work: (db: Database) => T) {
    const job = tail.then(async () => {
      const unlock = write ? await file.lock() : undefined;
      try {
        const db = await open();
        if (write) db.run("PRAGMA secure_delete=ON");
        const result = work(db);
        if (write && db.exec("SELECT changes()")[0].values[0][0]) {
          const bytes = db.export();
          await file.write(bytes);
          snapshot = digest(bytes);
        }
        return result;
      } catch (error) {
        current?.close();
        current = undefined;
        throw error;
      } finally {
        await unlock?.();
      }
    });
    tail = job.then(
      () => {},
      () => {},
    );
    return job;
  }
  function table(name: "settings" | "credentials"): StoragePort {
    return {
      keys: () =>
        run(false, (db) =>
          (db.exec("SELECT key FROM " + name)[0]?.values ?? []).map((row) =>
            String(row[0]),
          ),
        ),
      getItem: (key) =>
        run(false, (db) => {
          const row = db.exec("SELECT value FROM " + name + " WHERE key=?", [
            key,
          ])[0];
          return row ? unpack(row.values[0][0] as Uint8Array) : null;
        }),
      setItem: (key, value) =>
        run(true, (db) => {
          db.run(
            "INSERT INTO " +
              name +
              " VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value<>excluded.value",
            [key, pack(value)],
          );
        }),
      removeItem: (key) =>
        run(true, (db) => {
          db.run("DELETE FROM " + name + " WHERE key=?", [key]);
        }),
    };
  }
  return {
    storage: table("settings"),
    credentials: table("credentials"),
    flushConfig: () => run(false, () => {}),
  };
}
