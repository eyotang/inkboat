import type { Session } from "./session.ts";
import type { Services } from "./ports.ts";
import type { AgentTaskAction, AgentTaskView } from "../core/agentTasks.ts";
import {
  agentCoverView,
  coverGenerationError,
  coverInterrupted,
  localCoverImage,
  newAgentCoverTask,
  type AgentCoverTask,
} from "../core/agentCoverTask.ts";

type Book = ReturnType<Session["b"]>;
type Task = AgentCoverTask;
type Images = {
  inspect: (url: string) => Promise<unknown>;
  crop: (url: string) => Promise<string>;
};
type Advance = (from: number, to: number, owner: Book, thread: string) => void;
type Finished = (owner: Book, task: Task) => void;
type Live = { owner: Book; task: Task; controller: AbortController };
const outside = "请指定本会话的封面任务";
const storageError = "封面任务保存失败，请先重试保存";
const stale = "作品、会话或封面已经改变，请重新打开预览";
const original = (b: Book) => b.coverOverride ?? b.originalCover;
export function createAgentCoverQueue(
  session: Session,
  generate: Services["cover"],
  images: Images,
  threadId?: () => string,
) {
  const { b, data, ready, failed, repo, edit } = session;
  const running = new Map<string, Live>();
  const applying = new Map<Book, Task>();
  const listeners = new Set<Advance>();
  const completed = new Set<Finished>();
  const permits = new WeakMap<
    Task,
    { owner: Book; stamp: string; generation: number }
  >();
  let generation = 0;
  const stamp = (t: Task) =>
    JSON.stringify([t.id, t.thread, t.brief, t.bookTitle, t.modelCode]);
  const onAdvance = (callback: Advance) => {
    listeners.add(callback);
    return () => {
      listeners.delete(callback);
    };
  };
  const onFinished = (callback: Finished) => {
    completed.add(callback);
    return () => {
      completed.delete(callback);
    };
  };
  const present = (owner: Book, thread: string) =>
    ready() &&
    data().books.includes(owner) &&
    !!thread.trim() &&
    !owner.runs.some((r) => r.turn?.thread === thread && r.turn.removed);
  const stored = (owner: Book) =>
    data().books.includes(owner) ||
    data().trash.some((row) => row.book === owner);
  const current = (owner: Book, thread: string) =>
    present(owner, thread) &&
    owner === b() &&
    (!threadId || threadId() === thread);
  const linked = (owner: Book, thread: string) =>
    present(owner, thread) && owner.runs.some((r) => r.turn?.thread === thread);
  function locate(owner: Book, thread: string, id: string) {
    if (!linked(owner, thread)) return;
    const rows = owner.agentCovers?.filter((t) => t.id === id);
    if (
      rows?.length !== 1 ||
      rows[0].thread !== thread ||
      !owner.runs.some(
        (r) =>
          r.agentTaskId === id && r.turn?.thread === thread && !r.turn.removed,
      ) ||
      data().books.some(
        (o) => o !== owner && o.agentCovers?.some((t) => t.id === id),
      )
    )
      return;
    return rows[0];
  }
  function find(owner: Book, thread: string, id: string) {
    if (!current(owner, thread)) throw Error(outside);
    const task = locate(owner, thread, id);
    if (!task) throw Error(outside);
    return task;
  }
  function views(owner: Book, thread: string): AgentTaskView[] {
    if (!current(owner, thread) || !linked(owner, thread)) return [];
    const now = Date.now();
    const allowed = new Set(
      owner.runs
        .filter((r) => r.turn?.thread === thread && !r.turn.removed)
        .map((r) => r.agentTaskId),
    );
    return (owner.agentCovers ?? [])
      .filter((t) => t.thread === thread && allowed.has(t.id))
      .map((t) => agentCoverView(t, now))
      .sort((a, b) => b.created - a.created);
  }
  function eventMessage(
    owner: Book,
    thread: string,
    id: string,
  ): string | null {
    const task = current(owner, thread) ? locate(owner, thread, id) : undefined;
    if (!task || task.status !== "completed") return null;
    if (task.appliedAt)
      return (
        "作者已将生成的封面用于《" +
        task.bookTitle +
        "》，请简短确认，不要再生成新图。"
      );
    return (
      "《" +
      task.bookTitle +
      "》的封面已经生成，作者可以在右侧预览，点“采用为封面”才会写进作品。请用一句话说明画面是什么，并告诉作者想换风格或构图直接说就行。不要再生成新图。"
    );
  }
  function prepare(owner: Book, thread: string, brief: Task["brief"]) {
    if (!current(owner, thread)) throw Error(outside);
    if (failed()) throw Error(storageError);
    if (!generate) throw Error("请先启用本机封面服务");
    const task = newAgentCoverTask(owner.name, thread, brief);
    permits.set(task, { owner, stamp: stamp(task), generation });
    return task;
  }
  // Task metadata never changes a writing input. Cover adoption does, and thus
  // deliberately bypasses this progress-only notification.
  function progress(owner: Book, task: Task, change: () => void) {
    const before = repo.current();
    edit(() => {
      change();
      task.updated = Date.now();
    });
    const after = repo.current();
    if (after === before + 1)
      for (const callback of listeners)
        callback(before, after, owner, task.thread);
  }
  async function durable() {
    try {
      const outcome = await repo.drain();
      return (
        ready() &&
        !failed() &&
        outcome.primary === "saved" &&
        outcome.copy !== "failed"
      );
    } catch {
      return false;
    }
  }
  function abandon(owner: Book, task: Task, reason: string) {
    if (
      task.status !== "running" ||
      !ready() ||
      !stored(owner) ||
      !owner.agentCovers?.includes(task)
    )
      return;
    progress(owner, task, () => {
      task.status = "failed";
      task.error = reason;
    });
  }
  async function start(owner: Book, task: Task) {
    const permit = permits.get(task);
    if (
      !permit ||
      permit.owner !== owner ||
      running.has(task.id) ||
      task.status !== "running"
    )
      return;
    permits.delete(task);
    const { id, thread } = task;
    if (
      permit.generation !== generation ||
      permit.stamp !== stamp(task) ||
      !current(owner, thread) ||
      locate(owner, thread, id) !== task
    ) {
      abandon(owner, task, "作品、会话或封面简报已变化，请重新确认");
      return;
    }
    const controller = new AbortController();
    const handle = { owner, task, controller };
    running.set(id, handle);
    const linkedTask = () =>
      running.get(id) === handle &&
      !controller.signal.aborted &&
      permit.generation === generation &&
      locate(owner, thread, id) === task &&
      permit.stamp === stamp(task);
    const active = () => linkedTask() && task.status === "running";
    try {
      if (!(await durable())) {
        if (active())
          abandon(
            owner,
            task,
            "封面任务未保存，未请求图片模型，请重试保存后重新发起",
          );
        return;
      }
      if (!active()) return;
      const brief = task.brief;
      let image: string | undefined;
      try {
        if (!generate) throw Error();
        const url = await generate(brief.prompt, brief.size, {
          negativePrompt: brief.negativePrompt,
          signal: controller.signal,
        });
        if (!active()) return;
        if (!localCoverImage(url)) throw Error();
        await images.inspect(url);
        image = url;
      } catch {
        if (!active()) return;
      }
      if (!active()) return;
      progress(owner, task, () => {
        if (!image) {
          task.status = "failed";
          task.error = coverGenerationError;
          return;
        }
        task.status = "completed";
        task.imageUrl = image;
      });
      // If storage fails, keep the image in the unsaved library. A normal
      // retry saves the exact candidate without sending a second request.
      if (!(await durable()) || !linkedTask()) return;
      for (const callback of completed) callback(owner, task);
    } finally {
      if (running.get(id) === handle) {
        running.delete(id);
        abandon(owner, task, coverInterrupted);
      }
    }
  }
  async function control(
    owner: Book,
    thread: string,
    id: string,
    action: AgentTaskAction,
  ): Promise<AgentTaskView> {
    const task = find(owner, thread, id);
    if (action !== "cancel") throw Error("封面生成不能暂停，只能取消");
    if (task.status !== "running") throw Error("任务已经结束");
    const active = running.get(id);
    if (active?.task === task) {
      active.controller.abort();
      running.delete(id);
    }
    permits.delete(task);
    progress(owner, task, () => {
      task.status = "cancelled";
    });
    if (!(await durable())) throw Error("已中止本次生成，请重试保存取消记录");
    return agentCoverView(task);
  }
  function recover() {
    if (!ready()) return;
    const open = [...data().books, ...data().trash.map((row) => row.book)]
      .flatMap((owner) => owner.agentCovers ?? [])
      .filter((t) => t.status === "running" && running.get(t.id)?.task !== t);
    if (!open.length) return;
    edit(() => {
      for (const t of open) {
        t.status = "failed";
        t.error = coverInterrupted;
        t.updated = Date.now();
      }
    });
  }
  function dispose() {
    generation++;
    for (const { owner, task, controller } of running.values()) {
      controller.abort();
      abandon(owner, task, coverInterrupted);
    }
    running.clear();
  }
  function selection(owner: Book, thread: string, id: string) {
    const task = find(owner, thread, id);
    if (
      task.status !== "completed" ||
      !task.imageUrl ||
      !localCoverImage(task.imageUrl)
    )
      throw Error("图还没生成好");
    const image = task.imageUrl,
      initial = generation,
      cover = original(owner),
      prior = owner.coverOverride,
      name = owner.name;
    async function apply(visible: () => boolean = () => true) {
      const guard = () => {
        if (
          !visible() ||
          initial !== generation ||
          !current(owner, thread) ||
          locate(owner, thread, id) !== task ||
          task.status !== "completed" ||
          task.imageUrl !== image ||
          task.appliedAt ||
          prior !== owner.coverOverride ||
          cover !== original(owner) ||
          name !== owner.name
        )
          throw Error(stale);
        if (failed()) throw Error(storageError);
      };
      guard();
      if (applying.has(owner)) throw Error("本书有封面正在保存");
      applying.set(owner, task);
      try {
        if (!(await durable())) throw Error(storageError);
        guard();
        let cropped: string;
        try {
          cropped = await images.crop(image);
          if (!localCoverImage(cropped)) throw Error();
        } catch {
          throw Error("无法合成封面，请检查图片大小和格式");
        }
        guard();
        const stamp = Date.now(),
          updated = task.updated;
        edit(() => {
          owner.coverOverride = cropped;
          task.appliedAt = task.updated = stamp;
        });
        if (!(await durable())) {
          // Roll back only this exact attempt. Never undo a later author edit.
          if (ready() && stored(owner) && task.appliedAt === stamp) {
            edit(() => {
              if (owner.coverOverride === cropped) owner.coverOverride = prior;
              delete task.appliedAt;
              task.updated = updated;
            });
            await durable();
          }
          throw Error("采用封面未能保存，候选仍在，请重试保存");
        }
      } finally {
        applying.delete(owner);
      }
    }
    return { task, image, existing: !!cover, apply };
  }
  return {
    views,
    eventMessage,
    prepare,
    start,
    onAdvance,
    onFinished,
    control,
    selection,
    recover,
    dispose,
    pending: () => !!(running.size || applying.size),
  };
}
export type AgentCovers = ReturnType<typeof createAgentCoverQueue>;
