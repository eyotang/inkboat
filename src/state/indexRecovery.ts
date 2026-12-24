import { effect, cleanup, signal } from "nsh";
import { indexCursor, indexJob, type StudyJob } from "../core/breakdown";
import {
  pendingPositions,
  queueKey,
  restoreIndex,
  type IndexQueue,
} from "../core/indexQueue";
import { studyHash } from "../exchange/breakdown";
import type { createIndexStore } from "../persistence/indexQueue";
import type { createStudyWindows } from "./studyWindows";
import type { Session } from "./session";

type Book = ReturnType<Session["b"]>;
type Batch = { owner: Book; model: string; jobs: StudyJob[]; estimate: string };
export type Recovery = { raw: string; queue: IndexQueue };

// Only the local device's unfinished requests are eligible. An imported book
// cannot schedule model calls. Let the foreground and other windows finish
// first, then check their committed state before claiming the remaining work.
export function indexRecovery(
  session: Session,
  store: ReturnType<typeof createIndexStore>,
  windows: ReturnType<typeof createStudyWindows>,
  model: (owner: Book) => string,
  idle: () => boolean,
  notify: (owner: Book, text: string) => void,
  start: (
    batch: Batch,
    selected: Book["chapters"][number] | undefined,
    recovery: Recovery,
  ) => Promise<{ message: string } | undefined>,
) {
  let stopped = false,
    launched = false;
  let timer: number | undefined;
  let watch: number | undefined;
  let scanning = false;
  let reviewing: (owner: Book) => boolean = () => false;
  let modelsReady = false;
  const firstSeen = new Map<number, number>();
  const watchTick = 30_000;
  const backlogAge = 60_000;
  const { ready, failed, data, repo } = session;
  const valid = () => !stopped && ready() && !failed();
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(watch);
  };
  cleanup(stop);
  const paused = signal(new Map<Book, string>());
  function setPaused(owner: Book, queue?: IndexQueue, original?: string) {
    const next = new Map(paused());
    if (queue && queue.cursor < queue.positions.length)
      next.set(owner, original ?? JSON.stringify(queue));
    else next.delete(owner);
    paused.set(next);
  }
  async function handlePause(owner: Book, cancel: boolean) {
    const raw = paused().get(owner);
    if (!raw || !valid() || !data().books.includes(owner)) return;
    try {
      if (cancel) {
        await drop(owner, raw);
        notify(owner, "已取消续建，保留已生成的章节索引");
      } else await resume(owner, raw);
      if (paused().get(owner) === raw) setPaused(owner);
    } catch (error) {
      notify(
        owner,
        error instanceof Error ? error.message : "索引队列处理失败",
      );
    }
  }
  async function drop(owner: Book, raw: string) {
    const release = windows.acquire(owner, []);
    try {
      if (release) await repo.checkStudy();
      if (!valid() || (await store.read(owner.localBookId)) !== raw)
        throw Error("索引队列已变化，请重新打开工作台");
      await store.write(owner.localBookId, null);
      setPaused(owner);
    } finally {
      release?.();
    }
  }
  async function resume(owner: Book, raw: string) {
    const code = model(owner);
    let queue: IndexQueue;
    try {
      queue = restoreIndex(raw, owner, code, studyHash);
    } catch {
      await drop(owner, raw);
      notify(owner, "索引未续建，原稿、索引或模型已变化，请重新预览");
      return;
    }
    if (queue.cursor >= queue.positions.length) {
      await drop(owner, raw);
      notify(owner, "本机索引队列已结束，可重新预览缺少的章节");
      return;
    }
    const context = indexCursor(owner, studyHash);
    const jobs = pendingPositions(queue).map((n) =>
      indexJob(owner, n, studyHash, context(n)),
    );
    const result = await start(
      { owner, model: code, jobs, estimate: "" },
      jobs[0].source,
      { raw, queue },
    );
    if (result && valid()) notify(owner, result.message);
  }
  // A fresh launch resumes immediately. While running, only consider
  // approved queues old enough for the reference-book watch. Re-read after
  // sorting so an earlier book finishing cannot resurrect a cancelled job.
  async function inspect(startup: boolean | Map<Book, string>) {
    if (scanning || !valid()) return;
    scanning = true;
    const waiting = new Map<Book, string>();
    try {
      const keys = await store.keys();
      const now = Date.now();
      const candidates: { owner: Book; time: number; raw: string }[] = [];
      const live = new Set<number>();
      for (const owner of data().books.slice()) {
        if (!valid()) return;
        const id = owner.localBookId;
        if (keys && !keys.has(queueKey(id))) continue;
        const raw = await store.read(id);
        if (!raw) {
          if (paused().has(owner)) setPaused(owner);
          continue;
        }
        live.add(id);
        let time = firstSeen.get(id) ?? now;
        try {
          const stamp = JSON.parse(raw)?.enqueuedAt;
          if (Number.isSafeInteger(stamp) && stamp >= 0 && stamp <= now)
            time = stamp;
        } catch {
          /* restoreIndex discards unreadable records under lock */
        }
        firstSeen.set(id, time);
        if (
          startup === true ||
          (startup === false
            ? now - time >= backlogAge
            : startup.get(owner) === raw)
        )
          candidates.push({ owner, time, raw });
      }
      for (const id of firstSeen.keys())
        if (!live.has(id)) firstSeen.delete(id);
      if (!candidates.length || !valid()) return;
      windows.scan();
      if (idle())
        await repo.refreshStudy(data, data.set, () => valid() && idle());
      if (!valid()) return;
      // Register all eligible books in approval order before the worker claims
      // its first four slots. Each task rechecks its device record under lock.
      const eligible = candidates
        .sort((a, b) => a.time - b.time)
        .filter(({ owner, raw }) => {
          if (!data().books.includes(owner)) return false;
          if (!idle() || reviewing(owner) || windows.elsewhere(owner)) {
            waiting.set(owner, raw);
            return false;
          }
          return true;
        });
      await Promise.all(
        eligible.map(async ({ owner, raw }) => {
          try {
            await resume(owner, raw);
          } catch (e) {
            if (valid())
              notify(
                owner,
                e instanceof Error ? e.message : "索引未续建，请重新预览",
              );
          }
        }),
      );
    } catch {
      if (valid()) notify(session.b(), "无法读取本机章节索引队列");
    } finally {
      scanning = false;
      if (startup && valid() && waiting.size)
        timer = setTimeout(() => void inspect(waiting), 2000);
    }
  }
  function watchQueues() {
    clearInterval(watch);
    watch = setInterval(() => void inspect(false), watchTick);
  }
  function resumeAfterCancelledClose() {
    if (!stopped) return;
    stopped = false;
    if (modelsReady) watchQueues();
  }
  function resumeOnLoad(
    models: Promise<unknown>,
    hasPreview: (owner: Book) => boolean,
  ) {
    reviewing = hasPreview;
    effect(() => {
      if (launched || session.loading() || !ready() || failed()) return;
      launched = true;
      void models
        .then(async () => {
          modelsReady = true;
          if (stopped) return;
          watchQueues();
          await inspect(true);
        })
        .catch(() => {
          if (valid()) notify(session.b(), "无法读取本机章节索引队列");
        });
    });
  }
  return {
    setPaused,
    paused,
    handlePause,
    stop,
    resumeOnLoad,
    resumeAfterCancelledClose,
    stopped: () => stopped,
  };
}
