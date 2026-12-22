import type { Disk } from "./ports.ts";

export class ChangedLibrary extends Error {
  constructor() {
    super("书库已在其他窗口更改，请保留当前改稿并重新打开砚舟");
  }
}

// Only the packaged host provides the OS-backed lock. Never spin on the UI
// thread. Recheck both files after waiting, including before a restore.
export function libraryLock(disk: Disk, main: string, backup: string) {
  const lock = disk.dataDir ? disk.libraryLock : undefined;
  let baseline: string | undefined;
  async function exclusive<T>(work: () => Promise<T>) {
    if (!lock) return work();
    for (let i = 0; i < 250; i++) {
      const token = lock.enter();
      if (token) {
        try {
          return await work();
        } finally {
          lock.leave(token);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw Error("其他窗口正在保存，请稍后重试");
  }
  async function read(path: string) {
    try {
      return (await disk.readText(path)) ?? null;
    } catch (error) {
      if ((error as { code?: string }).code === "ENOENT") return null;
      throw error;
    }
  }
  async function inspect() {
    const version = lock?.stamp?.();
    if (version !== undefined && version === baseline)
      return { raw: null, copy: null, stamp: version, changed: false };

    const raw = await read(main);
    const copy = await read(backup);
    const stamp =
      version ??
      JSON.stringify(
        [raw, copy].map((s) => (s === null ? null : disk.fingerprint(s))),
      );
    return { raw, copy, stamp, changed: stamp !== baseline };
  }
  async function remember() {
    if (lock) baseline = lock.stamp?.() ?? (await inspect()).stamp;
  }
  async function check() {
    if (!lock) return;
    if (lock.stamp ? lock.stamp() !== baseline : (await inspect()).changed)
      throw new ChangedLibrary();
  }
  return {
    accept(stamp: string) {
      baseline = stamp;
    },
    exclusive,
    remember,
    check,
    inspect,
    enabled: !!lock,
  };
}
