import { signal as state } from "nsh";
import { assessGroup, claimGroup, type Result } from "../core/indexRounds";
import type { IndexQueue } from "../core/indexQueue";
import type { Disk } from "../persistence/ports";
import { cooldown } from "./studyRequest";

type Entry = { signal: AbortSignal; queue?: IndexQueue; pause: string };

// Book locks protect separate checkpoints. Only the shared worker decides
// which book sends next. A claim is fixed before its first request.
export function createIndexLane(disk: Disk) {
  const locks = disk.dataDir ? disk.studyLock : undefined;
  const waiting: Entry[] = [];
  const books = new Set<number>();
  function empty() {
    return {
      books: 0,
      rounds: 0,
      completed: 0,
      retried: 0,
      givenUp: 0,
      input: 0,
      output: 0,
      missing: 0,
    };
  }
  const summary = state(empty());
  let claim: Entry[] = [];
  let token = 0,
    group = "",
    formatOnly = 0;
  const listeners = new Set<() => void>();
  function wake() {
    for (const listener of [...listeners]) listener();
  }
  function wait(signal: AbortSignal) {
    return new Promise<void>((resolve) => {
      function done() {
        listeners.delete(done);
        signal.removeEventListener("abort", done);
        resolve();
      }
      listeners.add(done);
      signal.addEventListener("abort", done, { once: true });
      if (signal.aborted) done();
    });
  }
  function plan() {
    if (claim.length) return;
    const next = claimGroup(
      waiting.filter((row) => !row.pause && !row.signal.aborted),
    );
    if (!next?.slots.length) return;
    claim = next.slots;
    group = next.previous;
    if (!summary().rounds) formatOnly = claim[0].queue?.work.formatOnly ?? 0;
    summary.update((s) => ({ ...s, rounds: s.rounds + 1 }));
  }
  function join(
    id: number,
    signal: AbortSignal,
    status: (text: string) => void,
  ) {
    if (!waiting.length) {
      books.clear();
      summary.set(empty());
    }
    books.add(id);
    summary.update((s) => ({ ...s, books: books.size }));
    const row: Entry = { signal, pause: "" };
    waiting.push(row);
    function leave() {
      const i = waiting.indexOf(row);
      if (i !== -1) waiting.splice(i, 1);
      if (claim.includes(row)) {
        claim = claim.filter((slot) => slot !== row);
        if (!claim.length) group = "";
      }
      if (!waiting.length) {
        if (token) locks?.leave(token);
        token = 0;
        group = "";
        formatOnly = 0;
      }
      wake();
    }
    async function turn(queue: IndexQueue) {
      if (!row.queue) {
        row.queue = queue;
        if (queue.version === 1) row.pause = "";
        wake();
      }
      while (!signal.aborted) {
        if (row.pause && queue.version === 2) return row.pause;
        plan();
        if (claim[0] === row) {
          if (!locks || token) return "";
          token = locks.enter("index", "[]");
          if (token) return "";
          status("等待其他窗口完成章节索引");
          await cooldown(signal, 250);
        } else {
          status(
            queue.history
              ? "等待本批其他章节完成后重试"
              : "已排队，等待前一本书完成索引",
          );
          await wait(signal);
        }
      }
      throw Error("已停止索引");
    }
    function finish(
      outcome: Result,
      exhausted: boolean,
      usage: { input: number; output: number; missing: number },
    ) {
      if (claim.shift() !== row) throw Error("索引批次已变化，请重新预览");
      // The reference summary counts model usage of saved cards only,
      // including any correction needed to produce that card.
      summary.update((s) =>
        outcome === "s"
          ? {
              ...s,
              completed: s.completed + 1,
              input: s.input + usage.input,
              output: s.output + usage.output,
              missing: s.missing + usage.missing,
            }
          : {
              ...s,
              retried: s.retried + Number(!exhausted),
              givenUp: s.givenUp + Number(exhausted),
            },
      );
      if (row.queue?.version === 2) {
        group += outcome;
        if (!claim.length) {
          const decision = assessGroup(group, formatOnly);
          group = "";
          formatOnly = decision.formatOnly;
          if (decision.pause)
            for (const entry of waiting)
              if (entry.queue?.version !== 1) entry.pause = decision.pause;
        }
      }
      wake();
      return row.pause;
    }
    return {
      turn,
      finish,
      leave,
      cut: () => claim.length === 1 && (row.queue?.work.jobs.length ?? 0) > 1,
    };
  }
  return { join, summary };
}
