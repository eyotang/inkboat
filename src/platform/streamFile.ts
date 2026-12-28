import { readLimit, writeLimit } from "../persistence/fileBudget.ts";
import process from "process";
import { mkdir, readFile, writeFile, rename, unlink, rmdir } from "fs/promises";

async function pipe(command: string, args: string[], chunks: Iterable<string>) {
  const child = process.spawn(command, args, {
    stdin: "pipe",
    timeoutMs: 180000,
  });
  const done = new Promise<boolean>((resolve) =>
    child.on("exit", (e) => resolve(e.code === 0 && !e.error)),
  );
  let end = false;
  try {
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i += 65536) {
        const part = chunk.slice(i, i + 65536);
        for (;;) {
          try {
            child.write(part);
            break;
          } catch (error) {
            if ((error as { code?: string }).code !== "ERR_NSH_QUOTA_EXCEEDED")
              throw error;
            await new Promise((resolve) => setTimeout(resolve, 8));
          }
        }
      }
    }
    child.end();
    end = true;
    if (!(await done)) throw Error("数据文件写入未完成");
  } finally {
    if (!end) {
      child.kill();
      await done;
    }
    child.dispose();
  }
}
export async function buildDatabase(
  path: string,
  statements: Iterable<string>,
  assets: string[],
  verify: () => Promise<void>,
) {
  if (
    !process.dataDir ||
    !path.startsWith(process.dataDir + "/") ||
    !/^砚舟-\d+-[a-z0-9]+$/.test(path.slice(process.dataDir.length + 1))
  )
    throw Error("数据库路径异常");
  // Exclusive creation keeps the CLI away from pre-existing databases,
  // journals and symlinks. Never import a schema or trigger from a backup.
  await mkdir(process.dataDir, { recursive: true });
  if (
    assets.some(
      (key) =>
        !/^assets\/(images|fonts)\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(key),
    )
  )
    throw Error("附件路径错误");
  await mkdir(path, { mode: 0o700 });
  try {
    await pipe(
      "/usr/bin/sqlite3",
      ["-init", "/dev/null", "-safe", "-bail", "-batch", path + "/pending.db"],
      statements,
    );
    await verify();
    await rename(path + "/pending.db", path + "/InkBoat.db");
  } catch (error) {
    // Only files named by this freshly created export may be discarded.
    for (const entry of [
      "pending.db",
      "pending.db-journal",
      ...assets,
      ...assets.map((key) => key + ".tmp"),
    ]) {
      try {
        await unlink(path + "/" + entry);
      } catch {}
    }
    for (const suffix of ["/assets/images", "/assets/fonts", "/assets", ""]) {
      try {
        await rmdir(path + suffix);
      } catch {}
    }
    throw error;
  }
}
function* encoded(bytes: Uint8Array) {
  // Multiples of three keep the base64 stream free of interior padding.
  for (let i = 0; i < bytes.length; i += 3 * 8192)
    yield btoa(String.fromCharCode(...bytes.subarray(i, i + 3 * 8192)));
}
// GNU base64 has no output-path option; the host decodes stdout as text.
// Use the already permitted CLI with a fresh memory database, never a user
// database. Only generated integer suffixes enter SQL, never paths or data.
async function assemble(stage: string, bytes: Uint8Array, parts: string[]) {
  for (let i = 0; i < bytes.length; i += writeLimit) {
    const name = "chunk" + parts.length;
    parts.push(name);
    await writeFile(stage + "/" + name, bytes.slice(i, i + writeLimit));
  }
  const body = parts.map(name => "readfile('" + name + "')").join(" || ");
  const result = await process.run("/usr/bin/sqlite3", [
    "-init", "/dev/null", "-batch", "-bail", ":memory:",
    "SELECT writefile('pending', CAST(" + body + " AS BLOB));",
  ], { cwd: stage, timeoutMs: 180000 });
  if (result.code !== 0 || result.stdout.trim() !== String(bytes.length))
    throw Error("分块写入未完成");
}

export async function atomic(path: string, raw: string | Uint8Array) {
  const root = process.dataDir;
  if (!root) throw Error("缺少应用目录");
  await mkdir(root, { recursive: true });
  if (typeof raw === "string" && raw.length > readLimit)
    throw Error("单个数据文件超过 64 MiB");
  const content = typeof raw === "string" ? new TextEncoder().encode(raw) : raw;
  if (content.length > readLimit) throw Error("单个数据文件超过 64 MiB");
  if (content.length <= writeLimit && process.platform !== "linux") {
    await writeFile(path + ".tmp", content);
    await rename(path + ".tmp", path);
    return;
  }
  const stage =
    root + "/stream-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  await mkdir(stage, { mode: 0o700 });
  const tmp = stage + "/pending";
  const parts: string[] = [];
  try {
    if (content.length <= writeLimit) await writeFile(tmp, content);
    else if (process.platform === "linux") await assemble(stage, content, parts);
    else await pipe("/usr/bin/base64", ["-D", "-o", tmp], encoded(content));
    const saved = await readFile(tmp);
    if (saved.length !== content.length) throw Error("数据文件回读不一致");
    for (let i = 0; i < saved.length; i++) {
      if (saved[i] !== content[i]) throw Error("数据文件回读不一致");
      if ((i & 0xfffff) === 0xfffff)
        await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    await rename(tmp, path);
  } finally {
    for (const part of parts) {
      try { await unlink(stage + "/" + part); } catch {}
    }
    try {
      await unlink(tmp);
    } catch {}
    try {
      await rmdir(stage);
    } catch {}
  }
}
