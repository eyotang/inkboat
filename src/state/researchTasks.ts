import {publishAnswers} from "../core/attachmentPublication.ts";
import type { Session } from "./session.ts";
import type { Services } from "./ports.ts";
import {
  validateResearch,
  validateResearchTasks,
  checkResearchModel,
  type ResearchSource,
  type ResearchTask,
} from "../core/researchTask.ts";
import {
  matchSource,
  changed,
  researchPlan,
  taskSummary,
  analyzeChapter,
  analyzeReport,
} from "../core/researchPlan.ts";
import { studyHash } from "../exchange/breakdown.ts";
import { addStudyAnswer } from "../core/breakdown.ts";
import { studyPlan } from "../core/report.ts";
import { parseChapter, readJSON } from "../core/analysis.ts";
import { distill } from "../core/distillation.ts";
import { validSkill } from "../core/skills.ts";
import {
  sourcePage,
  validateBreakdown,
  readBreakdown,
} from "../core/readBreakdown.ts";
import type { Run } from "../core/writing.ts";

type Book = ReturnType<Session["b"]>;
type Args = Record<string, unknown>;
type Action = "pause" | "resume" | "cancel";
type Attachments = {
  published?(owner:Book,thread:string,file:string,revision:number):Book|undefined;
  resolve(owner: Book, thread: string, id: string): Book;
  revision(owner: Book, thread: string, id: string): number;
  read(args: Args): string;
};
export type ResearchReview = {
  task: ResearchTask;
  action?: Action;
  reanalyze: boolean;
};
const supported = (t: ResearchTask, action: Action) =>
  (action === "pause" && t.status === "running") ||
  (action === "resume" && (t.status === "paused" || t.status === "failed")) ||
  (action === "cancel" && !["completed", "cancelled"].includes(t.status));
const same = (a: ResearchSource, b: ResearchSource) =>
  "projectId" in a
    ? "projectId" in b && a.projectId === b.projectId
    : "attachmentId" in b &&
      a.attachmentId === b.attachmentId &&
      a.revision === b.revision;
const paused = Symbol("pause");
const stopped = Symbol("stop");
const saveFailed = Symbol("save");
const localError = "本机模型未返回完整结果，请检查模型后继续";
const failure = (e: unknown) =>
  e instanceof Error && e.message
    ? e.message.slice(0, 400)
    : "任务未完成，请检查后继续";
export function createResearchTasks(
  session: Session,
  run: Services["runLocal"],
  attachments?: Attachments,
) {
  const { b, data, ready, failed, edit, repo } = session;
  const active = new Map<string, AbortController>();
  type Advance = (
    from: number,
    to: number,
    owner: Book,
    thread: string,
  ) => void;
  const listeners = new Set<Advance>();
  type Finished = (owner: Book, task: ResearchTask) => void;
  const finished = new Set<Finished>();
  function onFinished(callback: Finished) {
    finished.add(callback);
    return () => {
      finished.delete(callback);
    };
  }
  function onAdvance(update: Advance) {
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }
  // Only advance guards for task metadata and the dedicated study records.
  // Installing a skill (or any manuscript/ordinary resource edit) stays fenced.
  function progress(owner: Book, t: ResearchTask, save: () => void) {
    const from = repo.current();
    edit(save);
    const to = repo.current();
    if (to === from + 1)
      for (const update of listeners) update(from, to, owner, t.thread);
  }
  const customPrompts = (kind: ResearchTask["kind"]) =>
    Object.fromEntries(
      Object.entries(data().promptEdits).filter(([key]) =>
        key.startsWith(kind + "."),
      ),
    );
  const promptKey = (kind: ResearchTask["kind"]) =>
    studyHash(JSON.stringify(customPrompts(kind)));
  function checkPrompts(t: ResearchTask) {
    if (t.promptKey && t.promptKey !== promptKey(t.kind))
      throw Error(
        (t.kind === "distillation" ? "文风蒸馏" : "拆书") +
          "提示词已变更，请恢复原设置或重新确认任务",
      );
  }
  const reviews = new WeakMap<
    ResearchReview,
    {
      owner: Book;
      thread: string;
      model: string;
      name: string;
      args: Args;
      stamp: string;
    }
  >();
  let closed = false;
  const current = (owner: Book, thread: string) =>
    ready() &&
    !closed &&
    data().books.includes(owner) &&
    !!thread &&
    !owner.runs.some((r) => r.turn?.thread === thread && r.turn.removed);
  function list(owner: Book, thread: string) {
    return current(owner, thread)
      ? (owner.researchTasks ?? []).filter((t) => t.thread === thread)
      : [];
  }
  function sourceFor(owner: Book, thread: string, target: ResearchSource) {
    if (!current(owner, thread)) throw Error("会话已移除");
    if ("attachmentId" in target) {
      if (
        !attachments ||
        attachments.revision(owner, thread, target.attachmentId) !==
          target.revision
      )
        throw Error(changed);
      return attachments.resolve(owner, thread, target.attachmentId);
    }
    const matches = data().books.filter(
      (book) => book.localBookId === target.projectId,
    );
    if (matches.length !== 1 || matches[0].studySource !== true)
      throw Error("请先导入参考书或拆书项目");
    return matches[0];
  }
  function targetFor(owner: Book, thread: string, args: Args): ResearchSource {
    if (typeof args.attachmentId === "string") {
      if (!attachments) throw Error("本会话没有可用附件");
      return {
        attachmentId: args.attachmentId,
        revision: attachments.revision(owner, thread, args.attachmentId),
      };
    }
    return { projectId: Number(args.projectId) };
  }
  function find(owner: Book, thread: string, id: unknown) {
    const tasks = list(owner, thread).filter((t) => t.id === id);
    if (
      tasks.length !== 1 ||
      data().books.some(
        (book) =>
          book !== owner && book.researchTasks?.some((t) => t.id === id),
      )
    )
      throw Error("请指定本会话的任务编号");
    return tasks[0];
  }
  function available(
    owner: Book,
    thread: string,
    target: ResearchSource,
    name?: string,
  ) {
    if (name && owner.skills.some((s) => s.name === name))
      throw Error("本书已有同名技能，请另取名称");
    for (const book of data().books) {
      for (const other of book.researchTasks ?? []) {
        if (!active.has(other.id)) continue;
        if (
          (same(target, other.target) &&
            ("projectId" in target ||
              (book === owner && other.thread === thread))) ||
          (book === owner && name && name === other.skillName)
        )
          throw Error("已有相关任务在执行，请先暂停或取消");
      }
    }
  }

  function read(owner: Book, thread: string, args: Args): string | undefined {
    const q = validateBreakdown(args);
    if (typeof q.taskId === "string" && q.taskId.startsWith("research-")) {
      const t = find(owner, thread, q.taskId);
      const source = sourceFor(owner, thread, t.target);
      matchSource(t, source, studyHash);
      const task = taskSummary(t, true);
      if (!q.chapter) return JSON.stringify(task);
      const c = t.chapters.find((r) => r.number === q.chapter);
      if (!c || t.kind !== "breakdown") throw Error("该章节不在拆书任务范围内");
      return JSON.stringify({
        task,
        chapter: {
          id: c.number,
          sortNo: c.number,
          title: c.title,
          done: !!c.output,
        },
        analysis: c.output ? parseChapter(readJSON(c.output), c.lines) : null,
        sourceChanged: false,
        ...(q.includeSource
          ? sourcePage(
              source.chapters[c.number - 1].body,
              q.paragraphFrom,
              q.characterOffset,
            )
          : {}),
      });
    }
    // Enrich an existing project or attachment view with this thread's jobs.
    if (
      q.taskId ||
      (!q.attachment && !q.projectId) ||
      !list(owner, thread).length
    )
      return;
    const target = targetFor(owner, thread, args);
    const jobs = list(owner, thread).filter((t) => same(t.target, target));
    if (!jobs.length) return;
    const source = sourceFor(owner, thread, target);
    const valid = jobs.filter((t) => {
      try {
        matchSource(t, source, studyHash);
        return true;
      } catch {
        return false;
      }
    });
    if (!valid.length) return;
    if (q.chapter && !q.attachment) return;
    const base =
      "attachmentId" in target
        ? attachments!.read(args)
        : readBreakdown(data().books, owner, args, studyHash);
    const result = JSON.parse(base);
    if (q.attachment) {
      const chapters = new Map<number, ResearchTask["chapters"][number]>();
      for (const job of valid)
        for (const c of job.chapters)
          if (c.output && !chapters.has(c.number)) chapters.set(c.number, c);
      if (q.chapter) {
        const c = chapters.get(q.chapter);
        if (c?.output) {
          result.analysis = parseChapter(readJSON(c.output), c.lines);
          result.status = "done";
        }
      } else {
        for (const c of result.chapters)
          if (chapters.has(c.sortNo)) c.status = "done";
        result.progress = Math.round(
          (100 * chapters.size) / source.chapters.length,
        );
        const whole = valid.find(
          (t) => t.report && t.chapters.length === source.chapters.length,
        );
        if (whole) result.report = taskSummary(whole, true).report;
      }
    }
    if (!q.chapter) {
      // A complete project report also appears as a derived study- entry.
      // Prefer its concrete job, which has an owning thread and real status.
      const published = valid.some(
        (t) =>
          t.report &&
          t.chapters.length === source.chapters.length &&
          t.report === JSON.stringify(result.report),
      );
      const older = (result.tasks ?? []).filter(
        (entry: { scope: string }) =>
          !(published && entry.scope.startsWith("全书报告")),
      );
      result.tasks = [...valid.map((t) => taskSummary(t)), ...older];
    }
    return JSON.stringify(result);
  }

  function reviewOf(
    owner: Book,
    thread: string,
    model: string,
    name: string,
    args: Args,
  ): ResearchReview {
    validateResearch(name, args);
    if (!current(owner, thread) || owner !== b() || failed())
      throw Error("请先核对当前会话和存档");
    if (name === "control_task") {
      const task = find(owner, thread, args.taskId),
        action = args.action as Action;
      if (!supported(task, action)) throw Error("任务状态已变化，请重新核对");
      if (action === "resume") {
        available(owner, thread, task.target, task.skillName);
        matchSource(task, sourceFor(owner, thread, task.target), studyHash);
        checkResearchModel(task.model);
        checkPrompts(task);
      }
      return { task, action, reanalyze: false };
    }
    checkResearchModel(model);
    const target = targetFor(owner, thread, args);
    const source = sourceFor(owner, thread, target);
    const task = researchPlan(
      source,
      target,
      thread,
      model,
      name === "run_distillation",
      args,
      list(owner, thread),
      studyHash,
    );
    task.promptKey = promptKey(task.kind);
    validateResearchTasks([{ ...task }]);
    available(owner, thread, target, task.skillName);
    return { task, reanalyze: args.reanalyze === true };
  }
  const stamp = (review: ResearchReview) => {
    const { created, id, ...plan } = review.task;
    return studyHash(
      JSON.stringify(
        review.action
          ? [id, review.action, plan.status, plan.model, plan.catalog]
          : [plan, review.reanalyze],
      ),
    );
  };
  function prepare(
    owner: Book,
    thread: string,
    model: string,
    name: string,
    args: Args,
  ) {
    const review = reviewOf(owner, thread, model, name, args);
    reviews.set(review, {
      owner,
      thread,
      model,
      name,
      args: JSON.parse(JSON.stringify(args)),
      stamp: stamp(review),
    });
    return review;
  }
  function accept(review: ResearchReview, reanalyze?: boolean) {
    const saved = reviews.get(review);
    if (!saved) throw Error("请重新核对任务");
    reviews.delete(review);
    const { owner, thread, model, name, args } = saved;
    const checked = reviewOf(owner, thread, model, name, args);
    if (stamp(review) !== saved.stamp || stamp(checked) !== saved.stamp)
      throw Error("内容或结果已变化，请重新预览");
    const { task: t, action } = review;
    if (action) {
      if (!list(owner, thread).includes(t)) throw Error("任务已移除");
      if (action === "resume") {
        progress(owner, t, () => {
          t.status = "running";
          delete t.error;
        });
        launch(owner, t);
      } else if (action === "cancel") {
        active.get(t.id)?.abort();
        active.delete(t.id);
        progress(owner, t, () => {
          t.status = "cancelled";
          delete t.error;
          delete t.cache;
        });
      } else
        progress(owner, t, () => {
          t.status = active.has(t.id) ? "pausing" : "paused";
        });
    } else {
      if (reanalyze ?? review.reanalyze)
        for (const c of t.chapters) {
          delete c.output;
          delete c.reused;
        }
      progress(owner, t, () => {
        (owner.researchTasks ??= []).unshift(t);
      });
      launch(owner, t);
    }
    return (
      (t.kind === "breakdown" ? "拆书" : "文风蒸馏") +
      " · 《" +
      t.title +
      "》" +
      t.scope +
      " · " +
      (action === "resume"
        ? "已提交继续请求"
        : action === "pause"
          ? "已提交暂停请求"
          : action === "cancel"
            ? "已取消，已完成结果保留"
            : "已提交任务") +
      "\n任务编号 " +
      t.id +
      (action === "cancel" ? "" : "\n请在本会话的任务卡查看进度和结果。")
    );
  }

  function launch(owner: Book, t: ResearchTask) {
    const controller = new AbortController();
    active.set(t.id, controller);
    void execute(owner, t, controller).finally(() => {
      if (active.get(t.id) === controller) active.delete(t.id);
    });
  }
  async function execute(
    owner: Book,
    t: ResearchTask,
    controller: AbortController,
  ) {
    const live = () =>
      active.get(t.id) === controller &&
      !controller.signal.aborted &&
      !closed &&
      data().books.includes(owner) &&
      owner.researchTasks?.includes(t);
    const checkpoint = async () => {
      const state = await repo.drain();
      if (!live()) throw stopped;
      if (state.primary !== "saved" || state.copy === "failed" || failed())
        throw saveFailed;
    };
    try {
      await checkpoint();
      const project = sourceFor(owner, t.thread, t.target);
      const chapters = matchSource(t, project, studyHash);
      const syncPublished=(number?:number)=>{
        const target=t.target;
        if(!("attachmentId" in target))return;
        const dest=attachments?.published?.(owner,t.thread,target.attachmentId,target.revision);
        if(dest)publishAnswers(dest,t,studyHash,number);
      };
      // Legacy unfinished tasks without a template stamp must keep their approved defaults.
      const prompts = t.promptKey ? customPrompts(t.kind) : {};
      const sampling = prompts[t.kind + ".system"]?.temperature;
      const titles = project.chapters.map((c) => c.title);
      const title = project.name;
      function check(before = false) {
        if (!live()) throw stopped;
        if (failed()) throw saveFailed;
        if (!current(owner, t.thread)) throw paused;
        if (before && t.status === "pausing") throw paused;
        checkPrompts(t);
        const now = sourceFor(owner, t.thread, t.target);
        if (
          now !== project ||
          title !== now.name ||
          titles.length !== now.chapters.length ||
          titles.some((s, i) => now.chapters[i].title !== s) ||
          chapters.some((c) => now.chapters[c.number - 1].body !== c.body)
        )
          throw Error(changed);
      }
      let usage = { inputTokens: 0, outputTokens: 0 };
      const metadata = (task: Run["task"]): Run => ({
        time: Date.now(),
        model: t.model,
        task,
        ...usage,
        output: "",
        applied: false,
      });
      async function complete(
        id: string,
        prompt: string,
        validate: (s: string) => void,
        temperature = sampling,
      ) {
        check(true);
        checkResearchModel(t.model);
        const hash = studyHash(
          JSON.stringify(
            temperature === undefined
              ? [id, prompt, t.model]
              : [id, prompt, t.model, temperature],
          ),
        );
        const old = t.cache?.find((c) => c.key === hash);
        if (old) {
          validate(old.output);
          return old.output;
        }
        const kind =
          t.kind === "distillation"
            ? "自定义"
            : id.startsWith("chapter:")
              ? "拆解"
              : "全书报告";
        let reply: Run;
        try {
          reply = await run(t.model, prompt, kind, {
            ...(temperature === undefined ? {} : { temperature }),
            signal: controller.signal,
            recordBook: { localBookId: owner.localBookId, name: owner.name },
          });
        } catch {
          throw Error(localError);
        }
        check();
        if (
          !reply.output?.trim() ||
          reply.output.length > 1000000 ||
          reply.output.includes("\0")
        )
          throw Error(localError);
        validate(reply.output);
        usage.inputTokens += reply.inputTokens || 0;
        usage.outputTokens += reply.outputTokens || 0;
        progress(owner, t, () => {
          (t.cache ??= []).push({ key: hash, output: reply.output, step: id });
        });
        await checkpoint();
        check();
        return reply.output;
      }
      check(true);
      if (t.kind === "distillation") {
        const skill = await distill(
          {
            title: t.title,
            chapters,
            skillName: t.skillName!,
            calibration: t.calibration,
            promptEdits: prompts,
            ...("projectId" in t.target
              ? { projectId: t.target.projectId }
              : {}),
          },
          complete,
        );
        check(true);
        if (
          !validSkill(skill) ||
          skill.name !== t.skillName ||
          owner.skills.some((s) => s.name === skill.name)
        )
          throw Error("技能无效或已有同名技能，未覆盖");
        edit(() => {
          owner.skills.push(skill);
          t.status = "completed";
          delete t.cache;
        });
      } else {
        for (const c of t.chapters) {
          if (c.output) continue;
          check(true);
          usage = { inputTokens: 0, outputTokens: 0 };
          const output = await analyzeChapter(
            project,
            c,
            studyHash,
            complete,
            prompts,
          );
          check();
          progress(owner, t, () => {
            if ("projectId" in t.target)
              addStudyAnswer(
                project,
                {
                  number: c.number,
                  source: project.chapters[c.number - 1],
                  key: c.key,
                  text: "",
                  task: "拆解",
                },
                metadata("拆解"),
                output,
              );
            c.output = output;
            syncPublished(c.number);
            delete t.cache;
          });
          await checkpoint();
        }
        check(true);
        usage = { inputTokens: 0, outputTokens: 0 };
        const report = await analyzeReport(
          t,
          project,
          studyHash,
          complete,
          prompts,
        );
        check(true);
        const plan =
          "projectId" in t.target &&
          t.chapters.length === project.chapters.length
            ? studyPlan(project, studyHash)
            : null;
        const publish =
          plan &&
          plan.items.every(
            (item, i) =>
              item.key === t.chapters[i].key &&
              JSON.stringify(item.analysis) === t.chapters[i].output,
          );
        progress(owner, t, () => {
          if (plan && publish)
            addStudyAnswer(
              project,
              {
                number: 0,
                key: plan.structuredKey,
                text: "",
                task: "全书报告",
              },
              metadata("全书报告"),
              report,
            );
          t.report = report;
          syncPublished();
          t.status = "completed";
          delete t.cache;
        });
      }
      await checkpoint();
      if (live() && t.status === "completed") {
        for (const callback of finished) callback(owner, t);
      }
    } catch (e) {
      if (!live() || e === stopped) return;
      if (e === saveFailed || failed()) {
        // Do not enqueue another write over a failed primary or backup.
        if (t.status !== "completed") {
          t.status = "failed";
          t.error = "存档失败，已停止。请先重试保存，再继续任务。";
        } else {
          t.error = "结果已生成，但主副存档未全部写入，请重试保存。";
        }
        data.set({ ...data() });
        return;
      }
      progress(owner, t, () => {
        if (e === paused) t.status = "paused";
        else {
          t.status = "failed";
          t.error = failure(e);
        }
      });
    }
  }
  function interrupt() {
    for (const job of active.values()) job.abort();
    if (ready() && !failed() && active.size) {
      edit(() => {
        for (const book of data().books)
          for (const t of book.researchTasks ?? [])
            if (active.has(t.id) && ["running", "pausing"].includes(t.status))
              t.status = "paused";
      });
    }
    active.clear();
  }
  function dispose() {
    closed = true;
    for (const job of active.values()) job.abort();
    active.clear();
    listeners.clear();
    finished.clear();
  }
  return {
    list,
    read,
    prepare,
    accept,
    dispose,
    interrupt,
    onAdvance,
    onFinished,
  };
}
export type ResearchTasks = ReturnType<typeof createResearchTasks>;
