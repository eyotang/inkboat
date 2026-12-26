import { cliTarget } from "../core/cliModels";
import { usage } from "../core/writing";
import { createIndexLane } from "./indexLane";
import { indexRounds, type Result } from "../core/indexRounds";
import { cooldown, studyRequest } from "./studyRequest";
import { indexRecovery, type Recovery } from "./indexRecovery";
import {
  advanceIndex,
  queueIndex,
  restoreIndex,
  localIndexModel,
  type IndexQueue,
} from "../core/indexQueue";
import { createIndexStore, QueueWriteError } from "../persistence/indexQueue";
import { cleanup, computed, effect, signal, type Signal } from "nsh";
import { DeclinedRequest, isRemote } from "../core/providers";
import {
  indexCursor,
  indexJob,
  verifyJob,
  readStudyAnswer,
  addStudyAnswer,
  type StudyJob,
} from "../core/breakdown";
import { bookLabel } from "../core/identity";
import { studyHash } from "../exchange/breakdown";
import { createStudyWindows } from "./studyWindows";
import type { Disk } from "../persistence/ports";
import type { Session } from "./session";
import type { Services } from "./ports";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
export type StudyBatch = {
  owner: Book;
  model: string;
  jobs: StudyJob[];
  estimate: string;
  approval?: object;
};
type Task = {
  cli: string | undefined;
  started: Signal<number>;
  report: boolean;
  indexing: boolean;
  owner: Book;
  controller: AbortController;
  restorePending: () => void;
  message: Signal<string>;
  processing: Signal<Chapter | null>;
  chapters: Chapter[];
  selected: Chapter | undefined;
};

// Only the view follows the current book. A confirmed batch always reads and
// writes the original book object, even when another project has the same IDs.
export function createStudyTasks(
  session: Session,
  disk: Disk,
  run: Services["runLocal"],
  model: (task: StudyJob["task"], index?: boolean, owner?: Book) => string,
) {
  const { b, data, edit, repo, ready, failed } = session;
  const active = signal<Task[]>([]);
  const store = createIndexStore(disk.storage);
  const indexLane = createIndexLane(disk);
  const notices = signal(new Map<Book, string>());
  function notify(owner: Book, text: string) {
    const next = new Map(notices());
    if (text) next.set(owner, text);
    else next.delete(owner);
    notices.set(next);
  }
  const find = (owner: Book) => active().find((row) => row.owner === owner);
  const current = computed(() => find(b()));
  const foreground = signal(false);
  const windows = createStudyWindows(
    session,
    disk,
    (owner) => !!find(owner),
    () => !foreground() && !active().length,
  );
  const running = () => !!current() || windows.elsewhere(b());
  const live = computed(() => [
    ...active().flatMap((row) => row.chapters),
    ...windows.live(),
  ]);
  // Foreground tools own the writable flag. Finishing a background job
  // must never unlock an unrelated import, editor request or other task.
  const busy: Signal<boolean> = Object.assign(() => foreground() || running(), {
    set: foreground.set,
    update: foreground.update,
  });
  function cancel() {
    const task = current();
    if (!task || task.controller.signal.aborted) return;
    task.restorePending();
    task.message.set(
      task.report ? "已停止生成全书报告" : "已取消，保留已完成的章节卡",
    );
    task.controller.abort();
  }
  effect(() => {
    for (const task of active())
      if (!data().books.includes(task.owner)) task.controller.abort();
  });
  const scheduler = indexRecovery(
    session,
    store,
    windows,
    (owner) => model("拆解", true, owner),
    () => !foreground() && !active().length,
    notify,
    start,
  );
  const interrupt = () => {
    scheduler.stop();
    active().forEach((task) => task.controller.abort());
  };
  cleanup(interrupt);

  async function start(
    batch: StudyBatch,
    selected: Chapter | undefined,
    recovery?: Recovery,
  ) {
    if (!ready() || failed() || !data().books.includes(batch.owner)) return;
    if (
      recovery
        ? scheduler.stopped() ||
          foreground() ||
          find(batch.owner) ||
          windows.elsewhere(batch.owner)
        : busy() || batch.owner !== b()
    )
      return;
    const id = batch.owner.localBookId;
    let queue: IndexQueue | undefined;
    let cancelled: Promise<void> | undefined;
    let stopRequested = false;
    let acquired = false;
    notify(batch.owner, "");
    const controller = new AbortController();
    const processing = signal<Chapter | null>(null);
    const message = signal("");
    // Only the exact pending marker installed by this batch can be undone.
    // Completed chapters and genuine errors have already replaced it.
    const claims = batch.jobs
      .filter((j) => !j.index)
      .flatMap(({ source, key }) =>
        source
          ? [
              {
                source,
                prior: source.studyWork,
                marker: { key, state: "pending" as const },
              },
            ]
          : [],
      );
    function restorePending() {
      stopRequested = true;
      if (queue && !cancelled) {
        cancelled = store.write(id, null).catch(() => {
          notify(batch.owner, "取消状态未保存，请检查设备存储");
        });
      }
      if (!ready() || failed() || !data().books.includes(batch.owner)) return;
      const remaining = claims.filter(
        ({ source, marker }) =>
          source.studyWork === marker && batch.owner.chapters.includes(source),
      );
      if (remaining.length)
        edit(() => {
          for (const { source, prior } of remaining) {
            if (prior) source.studyWork = prior;
            else delete source.studyWork;
          }
        });
    }
    const task = {
      cli: cliTarget(batch.model)?.provider.name,
      started: signal(0),
      report: batch.jobs[0].task === "全书报告",
      indexing: !!batch.jobs[0].index,
      owner: batch.owner,
      controller,
      processing,
      message,
      selected,
      restorePending,
      chapters: claims.map(({ source }) => source),
    };
    active.set([...active(), task]);
    const lane =
      task.indexing && localIndexModel(batch.model)
        ? indexLane.join(id, controller.signal, (text) => {
            processing.set(null);
            message.set(text);
          })
        : undefined;
    let release: (() => void) | undefined;
    let completedReport = false;
    const check = () => {
      if (
        controller.signal.aborted ||
        !data().books.includes(batch.owner) ||
        !ready() ||
        failed() ||
        model(batch.jobs[0].task, !!batch.jobs[0].index, batch.owner) !== batch.model
      )
        throw Error("作品、模型或存档状态已变化，请重新预览");
    };
    let done = 0;
    const failures: number[] = [];
    let firstError = "";
    async function checkpoint() {
      const saved = await repo.drain();
      if (saved.primary !== "saved" || saved.copy === "failed")
        throw Error("存档失败，已暂停，请先重试保存");
      check();
    }
    try {
      release = windows.acquire(
        batch.owner,
        // Index batches lock the entire book, without claiming ordinary
        // workbench chapter numbers (bounded to five by the native host).
        batch.jobs[0].index
          ? []
          : batch.jobs.filter((job) => job.source).map((job) => job.number),
      );
      acquired = true;
      if (release) await repo.checkStudy();
      check();
      const approved = batch.jobs[0].index
        ? indexCursor(batch.owner, studyHash)
        : null;
      for (const job of batch.jobs) {
        verifyJob(batch.owner, job, studyHash, data().promptEdits);
        if (
          approved &&
          JSON.stringify(approved(job.number)) !==
            JSON.stringify(job.index?.context)
        )
          throw Error("章节索引上下文已变化，请重新预览");
      }
      if (approved) {
        if (recovery) {
          if ((await store.read(id)) !== recovery.raw)
            throw Error("其他窗口已处理该索引队列");
          check();
          queue = restoreIndex(
            recovery.raw,
            batch.owner,
            batch.model,
            studyHash,
          );
          if (queue.cursor !== recovery.queue.cursor)
            throw Error("章节索引进度已变化，请重新预览");
        } else if (localIndexModel(batch.model)) {
          queue = queueIndex(
            batch.owner,
            batch.model,
            batch.jobs.map((j) => j.number),
            studyHash,
            2,
            Date.now(),
          );
          await store.write(id, queue);
        } else if (await store.read(id)) {
          await store.write(id, null);
        }
        check();
      }
      if (approved) scheduler.setPaused(batch.owner);
      async function verifyLaneEntry(queue: IndexQueue) {
        if (release) {
          await repo.refreshStudy(
            data,
            data.set,
            () => !controller.signal.aborted && ready() && !failed(),
          );
          await repo.checkStudy();
          check();
        }
        if ((await store.read(id)) !== (recovery?.raw ?? JSON.stringify(queue)))
          throw Error("章节索引队列已变化，请重新预览");
        check();
        const validated = restoreIndex(
          recovery?.raw ?? JSON.stringify(queue),
          batch.owner,
          batch.model,
          studyHash,
        );
        if (
          validated.cursor !== queue.cursor ||
          validated.completed !== queue.completed
        )
          throw Error("章节索引进度变化，请重新预览");
      }
      if (claims.length) {
        edit(() => {
          for (const { source, marker } of claims) source.studyWork = marker;
        });
        await checkpoint();
      }
      let tokens = { input: 0, output: 0, missing: 0 };
      async function completeChapter(outcome: Result = "s") {
        await checkpoint();
        if (!queue) return true;
        const decision = advanceIndex(
          queue,
          batch.owner,
          studyHash,
          outcome,
          lane?.cut(),
        );
        await store.write(id, queue);
        check();
        const pause =
          lane?.finish(outcome, decision.exhausted, tokens) ?? decision.pause;
        if (pause) {
          scheduler.setPaused(batch.owner, queue);
          notify(batch.owner, pause);
          throw Error(pause);
        }
        return decision.exhausted;
      }
      const byNumber = new Map(batch.jobs.map((j) => [j.number, j]));
      let context = batch.jobs[0].index
        ? indexCursor(batch.owner, studyHash)
        : null;
      let last = 0;
      for (
        let i = 0;
        queue ? queue.cursor < queue.positions.length : i < batch.jobs.length;
        i++
      ) {
        check();
        if (lane && queue) {
          const pause = await lane.turn(queue);
          check();
          if (pause) {
            // A queued book can be paused before its first model request.
            // Keep its persisted state byte-for-byte for a later cancellation.
            scheduler.setPaused(
              batch.owner,
              queue,
              i === 0 ? recovery?.raw : undefined,
            );
            notify(batch.owner, pause);
            throw Error(pause);
          }
          if (!i) await verifyLaneEntry(queue);
          check();
        }
        const preview = queue
          ? byNumber.get(queue.positions[queue.cursor])
          : batch.jobs[i];
        if (!preview) throw Error("索引范围变化，请重新预览");
        if (context && preview.number <= last)
          context = indexCursor(batch.owner, studyHash);
        last = preview.number;
        verifyJob(batch.owner, preview, studyHash, data().promptEdits);
        const job = context
          ? indexJob(
              batch.owner,
              preview.number,
              studyHash,
              context(preview.number),
            )
          : preview;
        task.started.set(Date.now());
        processing.set(job.source ?? null);
        message.set(
          (recovery
            ? "正在续建章节索引 "
            : job.index
              ? "正在生成章节索引 "
              : "正在生成 ") +
            (queue ? queue.cursor + 1 : done + failures.length + 1) +
            " / " +
            (queue?.positions.length ?? batch.jobs.length),
        );
        const count = queue?.version === 2 ? queue.work.jobs[0].count : 0;
        if (count) {
          const label = "第 " + job.number + " 章索引";
          const round = count + 1 + " / " + indexRounds + " 轮";
          message.set(label + "失败，等待第 " + round);
          await cooldown(controller.signal, count * 500);
          check();
          message.set(label + "正在进行第 " + round);
        }
        let answer: Awaited<ReturnType<typeof run>>, output: string;
        let received = false;
        tokens = { input: 0, output: 0, missing: 0 };
        try {
          ({ answer, output } = await studyRequest({
            queue,
            chapter: job.number,
            indexing: !!job.index,
            signal: controller.signal,
            verify() {
              check();
              verifyJob(batch.owner, job, studyHash, data().promptEdits);
            },
            save(q) {
              if (q.version === 2 && lane?.cut()) q.claimEnd = true;
              return store.write(id, q);
            },
            status: (value) => message.set(value),
            send: async (correction) => {
              received = false;
              return await run(
                batch.model,
                job.messages?.user ?? job.text,
                job.task,
                {
                  recordBook: {
                    localBookId: batch.owner.localBookId,
                    name: batch.owner.name,
                  },
                  studyReview: isRemote(batch.model)
                    ? {
                        approval: batch.approval,
                        label:
                          (job.index ? "Agent 索引 · 《" : "拆书 · 《") +
                          bookLabel(data(), batch.owner) +
                          "》 · " +
                          (job.source
                            ? "第" + job.number + "章 " + job.source.title
                            : "全书报告") +
                          (correction ? " · 上次返回未通过校验，请核对重试请求" : ""),
                        verify() {
                          check();
                          verifyJob(
                            batch.owner,
                            job,
                            studyHash,
                            data().promptEdits,
                          );
                        },
                      }
                    : undefined,
                  signal: controller.signal,
                  temperature: job.temperature,
                  ...(job.messages
                    ? {
                        system: job.messages.system + correction,
                        workflowScene: job.index
                          ? "Agent 索引"
                          : job.source
                            ? "拆书·单章拆解"
                            : "拆书·全书报告",
                      }
                    : {}),
                },
              );
            },
            parse(result) {
              received = true;
              if (lane) {
                const count = usage([result]);
                tokens.input += count.input;
                tokens.output += count.output;
                if (!count.input && !count.output) tokens.missing++;
              }
              return readStudyAnswer(batch.owner, job, result.output);
            },
          }));
          check();
          verifyJob(batch.owner, job, studyHash, data().promptEdits);
        } catch (error) {
          check();
          verifyJob(batch.owner, job, studyHash, data().promptEdits);
          const c = job.source;
          if (error instanceof QueueWriteError) throw error;
          if (error instanceof DeclinedRequest) {
            restorePending();
            await checkpoint();
            throw error;
          }
          if (c) {
            if (!job.index)
              edit(() => {
                c.studyWork = {
                  key: job.key,
                  state: received ? "invalid" : "unavailable",
                };
              });
            if (!received && !job.index && isRemote(batch.model)) restorePending();
            if (!(await completeChapter(received ? "f" : "e"))) continue;
            if (received || !isRemote(batch.model)) {
              failures.push(job.number);
              if (!firstError)
                firstError =
                  error instanceof Error ? error.message : "生成失败";
              continue;
            }
          }
          throw error;
        }
        edit(() => addStudyAnswer(batch.owner, job, answer, output));
        done++;
        await completeChapter();
      }
      if (failures.length) {
        message.set(
          "已完成 " +
            done +
            " / " +
            batch.jobs.length +
            " · " +
            firstError +
            (batch.jobs.length > 1
              ? " · 第" + failures.join("、") + "章失败，可单独重试"
              : ""),
        );
      } else if (batch.jobs[0].index)
        message.set("已生成 " + done + " 章的章节索引");
      else if (batch.jobs[0].messages && !batch.jobs[0].source) {
        message.set("全书报告已生成");
        completedReport = true;
      } else message.set("已保存 " + done + " 份拆解结果");
    } catch (e) {
      if (!controller.signal.aborted)
        message.set(
          "已完成 " +
            done +
            " / " +
            batch.jobs.length +
            " · " +
            (e instanceof Error ? e.message : "生成失败，请重新预览"),
        );
    } finally {
      if (
        stopRequested &&
        recovery &&
        !queue &&
        acquired &&
        (await store.read(id).catch(() => null)) === recovery.raw
      )
        await store
          .write(id, null)
          .catch(() => notify(batch.owner, "取消状态未保存，请检查设备存储"));
      if (cancelled) await cancelled;
      lane?.leave();
      release?.();
      active.update((list) => list.filter((row) => row !== task));
    }
    return { message: message(), completedReport };
  }
  return {
    indexSummary: indexLane.summary,
    paused: () => scheduler.paused().has(b()),
    handlePause: (cancel: boolean) => scheduler.handlePause(b(), cancel),
    resumeOnLoad: scheduler.resumeOnLoad,
    resumeAfterCancelledClose: scheduler.resumeAfterCancelledClose,
    drainQueue: store.drain,
    notices,
    active,
    windows,
    current,
    running,
    busy,
    foreground,
    start,
    cancel,
    interrupt,
    find,
    live,
  };
}
