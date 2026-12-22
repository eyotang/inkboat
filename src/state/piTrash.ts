import { threadTitles } from "../core/threadGroups";
import { signal, type Signal } from "nsh";
import { piFile } from "../core/piHistory";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import type { PiHistory } from "./piHistory";
import type { Attachments } from "./attachments";
export function createPiTrash(
  session: Session,
  timeline: PiHistory,
  busy: Signal<boolean>,
  attachments: Attachments,
) {
  type Book = ReturnType<Session["b"]>;
  const review = signal<{
    owner: Book;
    revision: number;
    targets: Run[];
    label: string;
  } | null>(null);
  const working = signal(false);
  const result = signal<{ owner: Book; text: string } | null>(null);
  const titles = () => {
    const title = threadTitles(session.b().runs);
    const byId = new Map<string, string>();
    for (const r of session.b().runs) {
      const t = r.turn;
      if (t?.removed && !byId.has(t.thread)) byId.set(t.thread, title(t));
    }
    return [...byId.entries()];
  };
  const reset = () => {
    review.set(null);
    result.set(null);
  };
  function prepare(thread?: string) {
    reset();
    if (!session.ready() || busy() || session.failed()) return;
    const owner = session.b(),
      targets = owner.runs.filter(
        (r) =>
          r.turn?.removed && (thread === undefined || r.turn.thread === thread),
      );
    if (!targets.length) return;
    review.set({
      owner,
      revision: session.repo.current(),
      targets,
      label:
        thread === undefined
          ? "全部 " + titles().length + " 个对话"
          : "「" + threadTitles(targets)(targets[0].turn!).slice(0, 40) + "」",
    });
  }
  async function confirm() {
    const op = review();
    if (!op || working() || busy()) return;
    const { owner, revision, targets } = op;
    const valid = () =>
      review() === op &&
      session.b() === owner &&
      session.ready() &&
      !session.failed() &&
      session.repo.current() === revision;
    const kept = owner.runs;
    const scopes = owner.attachmentScopes,
      tasks = owner.researchTasks,
      controls = owner.agentControls,
      batches = owner.agentBatches,
      covers = owner.agentCovers;
    const threads = new Set(targets.map((r) => r.turn!.thread));
    const removed = new Set(targets);
    const remaining = kept.filter((r) => !removed.has(r));
    const files = new Map<string, Run[]>();
    const rollback: Array<() => Promise<void>> = [];
    const report = (text: string) => result.set({ owner, text });
    for (const r of targets)
      if (r.pi) {
        const group = files.get(r.pi.session) ?? [];
        group.push(r);
        files.set(r.pi.session, group);
      }
    busy.set(true);
    working.set(true);
    try {
      if (
        !valid() ||
        (await session.repo.drain()).primary !== "saved" ||
        !valid()
      )
        throw Error();
      // A stale or unrelated file must never be deleted. If interrupted,
      // the complete book can re-create any earlier matching mirrors.
      for (const list of files.values()) {
        if (!valid()) throw Error();
        await timeline.remove(piFile(list, owner.localBookId));
      }
      for (const thread of threads) {
        if (!valid()) throw Error();
        const undo = await attachments.purge(owner, thread);
        if (undo) rollback.push(undo);
      }
      if (!valid()) throw Error();
      session.edit(() => {
        owner.runs = remaining;
        if (scopes)
          owner.attachmentScopes = scopes.filter((s) => !threads.has(s.thread));
        if (tasks)
          owner.researchTasks = tasks.filter((t) => !threads.has(t.thread));
        if (controls)
          owner.agentControls = controls.filter((t) => !threads.has(t.thread));
        if (batches)
          owner.agentBatches = batches.filter((t) => !threads.has(t.thread));
        if (covers)
          owner.agentCovers = covers.filter((t) => !threads.has(t.thread));
      });
      const state = await session.repo.drain();
      if (state.primary !== "saved") throw Error();
      report(
        state.copy === "failed"
          ? "对话已从主库删除，副本尚未同步，请重试保存"
          : "已彻底删除所选对话",
      );
    } catch {
      let incomplete = false;
      if (
        owner.runs === remaining &&
        session.data().books.includes(owner) &&
        session.repo.current() === revision + 1
      ) {
        try {
          session.edit(() => {
            owner.runs = kept;
            owner.attachmentScopes = scopes;
            owner.researchTasks = tasks;
            owner.agentControls = controls;
            owner.agentBatches = batches;
            owner.agentCovers = covers;
          });
        } catch {
          incomplete = true;
        }
      }
      for (const undo of rollback.reverse()) {
        try {
          await undo();
        } catch {
          incomplete = true;
        }
      }
      report(
        incomplete
          ? "删除中断，部分附件未能恢复。请检查原文件和书库保存状态"
          : "未完成删除，请检查保存状态和会话文件后重试",
      );
    } finally {
      review.set(null);
      working.set(false);
      busy.set(false);
    }
  }
  return {
    titles,
    working,
    prepare,
    confirm,
    reset,
    review: () => (review()?.owner === session.b() ? review() : null),
    message: () => (result()?.owner === session.b() ? result()?.text : ""),
  };
}
