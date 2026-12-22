import { queueKey, type IndexQueue } from "../core/indexQueue.ts";
import type { StoragePort } from "./ports.ts";

export class QueueWriteError extends Error {}

// The caller holds the study lock. Serialize a click on Stop behind an
// in-flight checkpoint so the earlier write cannot resurrect cancelled work.
export function createIndexStore(storage: StoragePort) {
  const inflight = new Map<string, Promise<void>>();
  const read = (id: number) => storage.getItem(queueKey(id));
  function write(id: number, state: IndexQueue | null) {
    const key = queueKey(id),
      value =
        state && state.cursor < state.positions.length
          ? JSON.stringify(state)
          : null;
    const previous = inflight.get(key);
    const work = (previous ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (value === null) await storage.removeItem(key);
        else await storage.setItem(key, value);
        if ((await storage.getItem(key)) !== value) throw Error();
      })
      .catch(() => {
        throw new QueueWriteError("章节索引队列保存失败，已暂停");
      });
    inflight.set(key, work);
    const release = () => {
      if (inflight.get(key) === work) inflight.delete(key);
    };
    work.then(release, release);
    return work;
  }
  async function drain() {
    while (inflight.size) await Promise.all(inflight.values());
  }
  const keys = async () =>
    storage.keys ? new Set(await storage.keys()) : undefined;
  return { read, write, drain, keys };
}
