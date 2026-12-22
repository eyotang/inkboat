import { signal } from "nsh";
import type { createPiTurn } from "../core/pi";
import type { ToolReply } from "../core/bookTools";
import type { Session } from "./session";

type Job = {
  owner: ReturnType<Session["b"]>;
  id: string;
  question: string;
  revision: number;
  checked?: number;
  cover?: { cancel(): void };
  ranking?: { review: { cancel(): void } };
};
type Saved<T> = {
  pending: T;
  controller?: AbortController;
  turn?: ReturnType<typeof createPiTurn>;
  message: string;
  stream: string;
  group: string;
  restore: () => void;
  reply?: ToolReply;
  failed?: boolean;
};

// Holding a round transfers ownership of the worker to this registry.
// Delivery and author-approved writes still run only on the matching thread.
export function piJobs<T extends Job>() {
  const held = signal<Saved<T>[]>([]);
  function close(job: Saved<T>) {
    job.pending.cover?.cancel();
    job.pending.ranking?.review.cancel();
    job.controller?.abort();
    job.turn?.close();
  }
  function release(id?: string) {
    const list = held();
    held.set(id ? list.filter((s) => s.pending.id !== id) : []);
    for (const job of list) if (!id || job.pending.id === id) close(job);
  }
  function take(id: string) {
    const job = held().find((s) => s.pending.id === id);
    if (job) held.set(held().filter((row) => row !== job));
    return job;
  }
  function settle(controller: AbortController, reply?: ToolReply) {
    const job = held().find((s) => s.controller === controller);
    if (!job) return;
    job.controller = undefined;
    if (reply && !controller.signal.aborted) job.reply = reply;
    else {
      job.failed = true;
      close(job);
    }
    held.set([...held()]);
  }
  // Only a plain answer saved on another thread can advance this fence.
  // Editing the manuscript, references, candidates or memory invalidates it.
  function advanced(owner: Job["owner"], from: number, to: number) {
    for (const { pending: p } of held()) {
      if (owner === p.owner && (p.checked ?? p.revision) === from)
        p.checked = to;
    }
  }
  return {
    advanced,
    release,
    take,
    settle,
    items: () =>
      held().map(({ pending: p, controller, reply, failed }) => ({
        id: p.id,
        question: p.question,
        status: controller
          ? "正在回复"
          : failed
            ? "未完成"
            : reply
              ? "已返回"
              : "待确认",
      })),
    hold: (job: Saved<T>) => held.set([...held(), job]),
    update: (controller: AbortController, text: string) => {
      const job = held().find((s) => s.controller === controller);
      if (job) job.stream = text;
    },
  };
}
