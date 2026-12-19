import { createRepository } from "../src/persistence/repository.ts";
import { initial } from "../src/core/library.ts";
import { mkdtemp, readFile, writeFile, rename, rm } from "node:fs/promises";
import { fork } from "node:child_process";
import { tmpdir } from "node:os";
import { once } from "node:events";
import assert from "node:assert/strict";
const child = !!process.send;
const dir = child
  ? process.argv[2]
  : await mkdtemp(tmpdir() + "/inkboat-delay-");
const read = async (p) => {
  try {
    return await readFile(p, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};
const library = initial();
const old = JSON.stringify(library);
library.books[0].chapters[0].body = "重启唯一松涛";
const raw = JSON.stringify(library);
const backup = dir + "/inkboat-recovery.json";
const repo = createRepository(
  {
    dataDir: dir,
    fingerprint: (s) => s,
    readText: read,
    storage: {
      getItem: (k) => read(dir + "/" + k),
      setItem: (k, v) => writeFile(dir + "/" + k, v),
      removeItem: (k) => rm(dir + "/" + k, { force: true }),
    },
    atomic: async (p, v) => {
      await writeFile(p + ".tmp", v);
      if (child && p === backup && v === raw)
        await new Promise((r) => setTimeout(r, 5000));
      await rename(p + ".tmp", p);
    },
  },
  (s) => {
    console.log(Date.now(), s);
    if (child && s.includes("正在写入副本")) process.send("locked");
  },
);
if (child) {
  repo.save(old);
  await repo.drain();
  repo.save(raw);
  await repo.drain();
} else {
  const proc = fork(import.meta.filename, [dir]);
  const end = once(proc, "exit");
  await Promise.race([
    once(proc, "message"),
    end.then(() => {
      throw Error("no pending indicator");
    }),
  ]);
  proc.kill("SIGKILL");
  await end;
  assert.equal(await read(repo.mainPath), raw);
  assert.equal(await read(backup), old);
  assert.equal(await read(backup + ".tmp"), raw);
  console.log("SIGKILL main new, backup old, staged new");
  const loaded = await repo.load();
  assert.equal(loaded.data.books[0].chapters[0].body, "重启唯一松涛");
  assert.equal(await read(repo.mainPath), raw);
  assert.equal(await read(backup), raw);
  console.log("PASS", loaded.status, "both full bytes match");
  await rm(dir, { recursive: true });
}
