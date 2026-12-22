import { hasAgentBatch } from "../core/agentBatch.ts";
import { createWorkflowOutline } from "./workflowOutline";
import { signal, cleanup, effect } from "nsh";
import { createWorkflowParagraph } from "./workflowParagraph";
import { canonicalModel, validModel } from "../core/modelProfiles";
import { workflowLocks, workflowStatus } from "../core/workflowLocks";
import {
  createTask,
  isUnfinished,
  stage,
  updateWords,
  type WorkflowTask,
} from "../core/workflowTask";
import {
  chapterStamp,
  restoreOriginal,
  createWorkflowWriter,
  currentChapter,
  finishChapter,
  queuedChapter,
  remainingChapters,
  resumableStep,
  targetChapter,
} from "./workflowWriter";
import type { Session } from "./session";
import type { Services } from "./ports";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
type Writer = ReturnType<typeof createWorkflowWriter>;
type Job = {
  writer: Writer;
  text: string;
  queued?: Chapter;
  resuming: boolean;
};
const noModel = "请先选择可用的正文模型";
const edited = "当前章节已移除或已有排版，请先核对正文";
const state = (t?: WorkflowTask) => t?.status;
export function createWorkflow(
  session: Session,
  services: Services,
  defaultModel: () => string,
  enabled: (code: string) => boolean,
  manualBusy: () => boolean,
  backgroundModel?: () => string,
  criticModel?: () => string,
) {
  const { b, edit, ready, failed } = session;
  const jobs = new Map<Book, Job>();
  const revision = signal(0),
    open = signal(false);
  const notice = signal<{ owner: Book; text: string } | null>(null);
  let last = 0;
  function notify() {
    revision.set(++last);
  }
  function report(text: string) {
    notice.set({ owner: b(), text });
  }
  function busy(owner = b()) {
    revision();
    return jobs.has(owner);
  }
  function task(owner = b()): WorkflowTask | undefined {
    const t = owner.workflow;
    // A live request is never reconstructed from imported data.
    const status = workflowStatus(t, busy(owner));
    if (!t || !status || t.status === status) return t;
    return {
      ...t,
      status,
      stage:
        status === "review_required" ? "请确认本章" : "生成中断，可从断点继续",
    };
  }
  // The automatic rail can be collapsed while workflow mode remains active.
  // Switching to ordinary editing affects only proactive edits, never writes
  // to a live target, including a book running in the background.
  let railMode: (() => boolean) | undefined;
  function bindMode(read: () => boolean) {
    railMode = read;
    return () => {
      if (railMode === read) railMode = undefined;
    };
  }
  function locks(owner: Book, chapter?: Chapter, workflowMode = false) {
    session.data();
    revision();
    const job = jobs.get(owner),
      t = owner.workflow;
    const status = workflowStatus(t, !!job);
    const queued = status === "queued";
    // A completed chapter's ID remains visible while indexing story state
    // and planning another volume. Neither phase writes to that chapter.
    const target =
      !!chapter &&
      (queued
        ? chapter === job?.queued
        : !!(
            t?.currentChapterId &&
            chapter.workflowId === t.currentChapterId &&
            (chapter.workflowIncomplete !== false || t.review) &&
            (owner.chapters[owner.index] === chapter ||
              owner.chapters[t.chapterNo - 1] === chapter ||
              owner.chapters.includes(chapter))
          ));
    // In a book with no chapters the first keystroke would materialize a
    // chapter, altering the directory while its first batch is being planned.
    const waiting =
      !owner.chapters.length || (queued && !!job?.resuming && !job.queued);
    return workflowLocks(status, target, workflowMode, waiting);
  }
  const contentLocked = (chapter = session.c(), owner = b()) =>
    locks(owner, chapter).content;
  const structureLocked = (owner = b()) => locks(owner).structure;
  const inWorkflow = () => railMode?.() ?? open();
  const actionLocked = (chapter = session.c(), owner = b()) =>
    locks(owner, chapter, owner === b() && inWorkflow()).action;
  const model = (owner: Book = b()) =>
    owner.workflowModel || defaultModel().trim();
  const usable = (owner: Book) =>
    validModel(model(owner)) && enabled(model(owner)) ? model(owner) : "";
  function setModel(code: string) {
    if (!ready()) return;
    const owner = b();
    if (code.trim() && (!validModel(code) || !enabled(code)))
      return report(noModel);
    edit(() => {
      if (code.trim()) owner.workflowModel = canonicalModel(code);
      else delete owner.workflowModel;
    });
    report(busy() ? "新模型将从下一章生效" : "本书模型已更新");
  }
  function remaining() {
    try {
      return remainingChapters(b());
    } catch {
      return 0;
    }
  }
  function unavailable() {
    if (!ready() || failed()) return "请先确认书库已保存";
    if (busy()) return "本书正在生成";
    if (hasAgentBatch(b())) return "请先完成或取消 Agent 连写任务";
    if (manualBusy() || b().chapters.some((c) => c.step && !resumableStep(c)))
      return "请先处理手动队列中的章节";
    if (!usable(b())) return noModel;
    return "";
  }
  function reason() {
    if (!b().prosePlan) return "请从工作流建书建立章节计划";
    if (isUnfinished(task())) return "已有生成任务，请从断点继续";
    const error = unavailable();
    if (error) return error;
    try {
      if (!remainingChapters(b())) return "没有待生成的章纲";
    } catch (e) {
      return e instanceof Error ? e.message : "请先核对目录";
    }
    return "";
  }
  function launch(
    owner: Book,
    t: WorkflowTask,
    change: () => void,
    plot?: string,
    accepted?: Chapter,
  ) {
    if (jobs.has(owner) || !ready()) return;
    const writer = createWorkflowWriter(
      session,
      services,
      owner,
      t,
      () => usable(owner),
      (text) => {
        const job = jobs.get(owner);
        if (job?.writer !== writer) return;
        job.text = text;
        notify();
      },
      () => {
        if (jobs.get(owner)?.writer === writer) {
          jobs.delete(owner);
          notify();
        }
      },
      backgroundModel,
      criticModel,
    );
    const job: Job = {
      writer,
      text: "",
      resuming:
        t.status === "paused" ||
        t.status === "failed" ||
        (owner.workflow === t && task(owner)?.status === "interrupted"),
    };
    jobs.set(owner, job);
    notice.set(null);
    edit(() => {
      owner.workflow = t;
      t.errorMessage = "";
      t.model = usable(owner);
      change();
      if (!accepted) job.queued = queuedChapter(owner, t);
      stage(t, plot !== undefined ? "正在准备新章纲" : "等待生成", "queued");
    });
    notify();
    void writer.run(plot, accepted);
  }
  function start() {
    const issue = reason();
    if (issue) return report(issue);
    const owner = b();
    launch(owner, createTask(model(), remaining()), () => {
      // Old wizard versions only made unstarted local queue slots.
      for (const c of owner.chapters) if (resumableStep(c)) c.step = null;
    });
  }
  function pause(owner = b()) {
    if (owner.workflow?.single) return;
    jobs.get(owner)?.writer.stop("paused");
  }
  function resume() {
    const owner = b(),
      t = owner.workflow;
    const status = state(task());
    if (
      !t ||
      t.single ||
      !status ||
      !["failed", "paused", "interrupted"].includes(status)
    )
      return;
    const issue = unavailable();
    if (issue) return report(issue);
    const c = currentChapter(owner, t);
    if ((t.single || t.checkpoint || t.rewrite) && !c) return report(edited);
    if (c?.workflowIncomplete && (c.formatted || c.rich || c.step))
      return report(edited);
    launch(owner, t, () => {
      if (c && c.workflowIncomplete) {
        // The author may have edited or entirely cleared the saved prefix.
        if (t.checkpoint && t.checkpoint.source !== c.body) {
          delete t.checkpoint;
          delete t.rewrite;
        }
        if (t.rewrite && !t.checkpoint && c.body !== t.rewrite.baseText)
          delete t.rewrite;
        updateWords(t, t.checkpoint?.text ?? (t.rewrite ? "" : c.body));
      }
    });
  }
  function cancel(owner = b()) {
    const t = owner.workflow;
    if (!ready() || !t || !isUnfinished(t)) return;
    if (busy(owner)) return jobs.get(owner)?.writer.stop("canceled");
    const c = currentChapter(owner, t);
    edit(() => {
      if (c && (t.single || t.review)) c.workflowIncomplete = false;
      delete t.review;
      delete t.plot;
      delete t.checkpoint;
      delete t.rewrite;
      delete t.preRewrite;
      t.errorMessage = "";
      try {
        t.remainingChapters = remainingChapters(owner);
      } catch {
        /* Keep the last valid count. */
      }
      stage(t, "已停止", "canceled");
    });
    notice.set(null);
  }
  function discardRewrite() {
    const owner = b(),
      t = owner.workflow;
    if (!t?.single || !t.review || busy() || !ready()) return;
    const c = currentChapter(owner, t);
    if (
      !c ||
      !t.preRewrite ||
      t.preRewrite.version !== chapterStamp(c) ||
      c.formatted ||
      c.rich
    )
      return report(
        "重写后章节又有修改，已保留当前正文。可从历史版本查看原稿。",
      );
    edit(() => {
      restoreOriginal(c, t);
      delete t.rewrite;
      delete t.review;
      delete t.plot;
      stage(t, "已恢复重写前原稿", "canceled");
    });
    notice.set(null);
  }
  function review(
    action: "accept" | "rewrite" | "plot",
    feedback = "",
    asRule = false,
  ) {
    const owner = b(),
      t = owner.workflow;
    if (!t?.review || t.plot || task()?.status !== "review_required" || busy())
      return;
    const c = currentChapter(owner, t);
    const text = feedback.trim();
    if (
      !c ||
      !c.body.trim() ||
      c.step ||
      (action !== "accept" && (c.formatted || c.rich))
    )
      return report(edited);
    if (text.length > 500) return report("补充要求最多 500 字");
    const rule = asRule && text;
    const rules = [owner.prosePlan?.writingRules, rule]
      .filter(Boolean)
      .join("\n");
    if (rule && (!owner.prosePlan || rules.length > 4000))
      return report("写作规则最多 4000 字");
    const issue = unavailable();
    if (issue && (action !== "accept" || issue !== noModel))
      return report(issue);
    if (action === "accept" && t.single) {
      edit(() => {
        if (rule && owner.prosePlan) owner.prosePlan.writingRules = rules;
        updateWords(t, c.body);
        finishChapter(owner, c, t);
        t.progress = 100;
        stage(t, "已接受本章", "succeeded");
      });
      notice.set(null);
      return;
    }
    launch(
      owner,
      t,
      () => {
        if (rule && owner.prosePlan) owner.prosePlan.writingRules = rules;
        targetChapter(owner, c, t);
        if (t.single && t.preRewrite?.version !== chapterStamp(c)) {
          t.preRewrite = {
            title: c.title,
            body: c.body,
            plan: c.prosePlan ? { ...c.prosePlan } : undefined,
            version: chapterStamp(c),
          };
        }
        if (action === "accept") {
          updateWords(t, c.body);
          t.suggestions = t.review;
          finishChapter(owner, c, t);
        } else if (action === "rewrite") {
          const instruction =
            [text, ...t.review!.issues].filter(Boolean).join("\n") ||
            "重写本章";
          t.rewrite = { instruction, baseText: c.body };
          c.workflowIncomplete = true;
          delete t.review;
          delete t.checkpoint;
        }
      },
      action === "plot" ? text : undefined,
      action === "accept" ? c : undefined,
    );
  }
  function confirmPlot(accept: boolean) {
    const owner = b(),
      t = owner.workflow,
      plot = t?.plot;
    if (!t || !plot || !ready() || busy()) return;
    if (!accept) {
      edit(() => {
        delete t.plot;
        if (t.single && !currentChapter(owner, t)?.workflowIncomplete) {
          delete t.review;
          delete t.preRewrite;
          stage(t, "已放弃新章纲", "canceled");
        } else stage(t, "请确认本章", "review_required");
      });
      return;
    }
    const c = currentChapter(owner, t);
    if (!c || c.formatted || c.rich || c.step) return report(edited);
    if (plot.version !== chapterStamp(c))
      return report("原稿或章纲已修改，已保留当前版本。请丢弃候选后重新调整。");
    const issue = unavailable();
    if (issue) return report(issue);
    launch(owner, t, () => {
      c.title = t.currentChapterTitle = plot.title;
      c.prosePlan = {
        summary: plot.summary,
        detail: "",
        expanded: false,
        outlineSource: "volume_ai",
      };
      c.workflowIncomplete = true;
      t.rewrite = {
        baseText: c.body,
        instruction: plot.instruction || "依照新章纲重新创作本章，替换原剧情。",
      };
      if (t.preRewrite) t.preRewrite.version = chapterStamp(c);
      delete t.plot;
      delete t.review;
      delete t.checkpoint;
    });
  }
  function rewrite(mode: "rewrite" | "plot", feedback = "", asRule = false) {
    const owner = b(),
      c = session.c(),
      text = feedback.trim();
    if (isUnfinished(task())) return report("请先完成或停止当前任务");
    if (
      !owner.chapters.includes(c) ||
      !c.body.trim() ||
      c.formatted ||
      c.rich ||
      c.step
    )
      return report(edited);
    if (text.length > 500) return report("补充要求最多 500 字");
    const rules = [owner.prosePlan?.writingRules, text]
      .filter(Boolean)
      .join("\n");
    if (asRule && text && (!owner.prosePlan || rules.length > 4000))
      return report("写作规则最多 4000 字");
    const issue = unavailable();
    if (issue) return report(issue);
    const t = createTask(model(), 1);
    launch(
      owner,
      t,
      () => {
        t.single = true;
        if (asRule && text && owner.prosePlan)
          owner.prosePlan.writingRules = rules;
        targetChapter(owner, c, t);
        t.preRewrite = {
          title: c.title,
          body: c.body,
          plan: c.prosePlan ? { ...c.prosePlan } : undefined,
          version: chapterStamp(c),
        };
        if (mode === "plot") t.review = { summary: "待确认新章纲", issues: [] };
        else {
          c.workflowIncomplete = true;
          t.rewrite = { instruction: text || "重写本章", baseText: c.body };
        }
      },
      mode === "plot" ? text : undefined,
    );
  }
  function interrupt() {
    for (const { writer } of [...jobs.values()]) writer.stop("interrupted");
  }
  effect(() => {
    session.data();
    for (const { writer } of jobs.values())
      if (!writer.attached()) writer.stop("interrupted");
  });
  cleanup(interrupt);
  return {
    outline: createWorkflowOutline(session),
    ...createWorkflowParagraph(session, services.runLocal, () => usable(b())),
    open,
    bindMode,
    inWorkflow,
    contentLocked,
    structureLocked,
    actionLocked,
    task,
    busy,
    model,
    setModel,
    start,
    pause,
    resume,
    cancel,
    review,
    confirmPlot,
    rewrite,
    discardRewrite,
    remaining,
    interrupt,
    canStart: () => !reason(),
    message: () =>
      notice()?.owner === b()
        ? notice()!.text
        : !isUnfinished(task())
          ? reason()
          : "",
    preview: () => {
      revision();
      const owner = b(),
        t = task();
      if (!t) return "";
      return (
        jobs.get(owner)?.text ||
        t.checkpoint?.text ||
        currentChapter(owner, t)?.body ||
        ""
      );
    },
  };
}
