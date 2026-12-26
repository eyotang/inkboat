import {repairStudy} from "./studyRepair";
import type { StudyRecipe } from "../core/studyRecipes";
import type { createStudyTasks, StudyBatch } from "./studyTasks";
import { signal, computed } from "nsh";
import {
  indexJob,
  indexCursor,
  workbenchChapterJob,
  reportJob,
  workbenchReportJob,
  type StudyJob,
} from "../core/breakdown";
import { studyPlan } from "../core/report";
import { checkSection, sectionAt, recycleSection } from "../core/sections";
import { chapterText, paragraphs, reportText } from "../core/analysis";
import { pacing, comparePacing } from "../core/pacing";
import { bookLabel } from "../core/identity";
import { studyHash } from "../exchange/breakdown";
import { createProjects } from "./projects";
import { createStudyIndex } from "./studyIndex";
import { batchLimit, selectionLabel } from "../core/studyWork";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
export function createBreakdown(
  session: Session,
  disk: Desktop,
  tasks: ReturnType<typeof createStudyTasks>,
  model: (task: StudyJob["task"], index?: boolean) => string,
  beforePreview: () => void,
) {
  const { b, data, edit, repo, ready, failed } = session;
  const { busy, running } = tasks;
  const projects = createProjects(session, disk, busy);
  const open = signal(false),
    selected = signal<Chapter | null>(null),
    compare = signal<Book | null>(null);
  const view = signal<"章节卡" | "全书报告" | "节奏对比" | "项目交换">(
    "章节卡",
  );
  const message = signal(""),
    preview = signal<StudyBatch | null>(null),
    page = signal(0);
  const reportOpen = signal(false);
  const pacingOpen = signal(false);
  function showPacing() {
    if (!running()) {
      preview.set(null);
      message.set("");
    }
    page.set(0);
    pacingOpen.set(true);
  }
  function closePacing() {
    pacingOpen.set(false);
    preview.set(null);
  }
  const processing = () => tasks.current()?.processing() ?? null;
  const highlight = signal(0);
  const plan = computed(() =>
    studyPlan(open() ? b() : { name: "", chapters: [], runs: [] }, studyHash),
  );
  const directory = createStudyIndex(session, plan, open, tasks.live, () =>
    preview.set(null),
  );
  const current = () =>
    b().chapters.find((c) => c === selected()) ?? b().chapters[0];
  const item = () => {
    const row = plan().items.find((r) => r.chapter === current());
    return row?.retained ? { ...row, analysis: row.retained } : row;
  };
  const missing = () => plan().items.filter((r) => !r.analysis);
  const details = () => {
    const row = item();
    if (!row) return "本章没有正文";
    return row.analysis
      ? chapterText(row.analysis)
      : row.output
        ? "已有文字拆解，可继续生成章节卡"
        : "待拆解";
  };
  const fullText = () => {
    const r = plan().review;
    if (!r && plan().sections().length > 1)
      return "长篇按章分段，请逐段确认，已生成的小结可一并导出。";
    return r
      ? reportText(r)
      : !plan().count || missing().length
        ? "生成全书报告前，请完成所有非空章节的章节卡"
        : "章节卡已齐，可以预览全书报告的生成材料";
  };
  function cancel() {
    tasks.cancel();
    preview.set(null);
  }
  function reset() {
    reportOpen.set(false);
    pacingOpen.set(false);
    preview.set(null);
    directory.reset();
    projects.reset();
    view.set("章节卡");
    open.set(false);
    selected.set(null);
    compare.set(null);
    highlight.set(0);
    message.set("");
    page.set(0);
  }
  const bookmarks = new WeakMap<Book, Chapter>();
  function show() {
    const last = bookmarks.get(b());
    selected.set(last && b().chapters.includes(last) ? last : tasks.current()?.selected ?? b().chapters[b().index] ?? null);
    open.set(true);
  }
  function change(v: ReturnType<typeof view>) {
    if (!running()) {
      preview.set(null);
      message.set("");
    }
    projects.reset();
    view.set(v);
    highlight.set(0);
    page.set(0);
  }
  function choose(c: Chapter) {
    if (!b().chapters.includes(c)) return;
    if (pacingOpen()) closePacing();
    bookmarks.set(b(), c);
    selected.set(c);
    change("章节卡");
  }
  function removeChapter(chapter: Chapter, expectedRevision: number) {
    const owner = b();
    const section = sectionAt(
      owner,
      "chapter",
      owner.chapters.indexOf(chapter),
    );
    if (!owner.studySource || !section || expectedRevision !== repo.current()) {
      message.set("目录已变化，请重新选择");
      return;
    }
    if (
      !open() ||
      busy() ||
      !ready() ||
      failed() ||
      session.access.structureLocked()
    ) {
      message.set("当前无法修改目录，请检查任务和存档状态");
      return;
    }
    const reason = checkSection(owner, section);
    if (reason) {
      message.set(reason);
      return;
    }
    const selectedChapter = current();
    beforePreview();
    change("章节卡");
    directory.reset();
    edit(() => {
      recycleSection(owner, section);
      if (owner.studyProject)
        owner.studyProject.updated = new Date().toISOString();
    });
    selected.set(
      selectedChapter === chapter
        ? (owner.chapters[0] ?? null)
        : selectedChapter,
    );
    message.set("章节已移入回收站");
  }
  function removeRecipe(recipe: StudyRecipe) {
    if (
      !ready() ||
      failed() ||
      busy() ||
      !b().studyProject?.recipes?.includes(recipe) ||
      recipe.deletedAt !== undefined
    ) {
      message.set("当前无法删除配方，请检查项目、任务和存档状态");
      return;
    }
    edit(() => {
      recipe.deletedAt = Date.now();
    });
    message.set("配方已删除");
  }
  function continueChapter() {
    if (busy()) return;
    const target =
      directory
        .rows()
        .find(
          (row) =>
            row.chapter === current() && row.key && (!row.done || row.error),
        ) ?? directory.next()[0];
    if (!target) return;
    choose(target.chapter);
    prepare("chapter");
  }
  function reference() {
    const a = item()?.analysis?.outline.find((o) => o.id === highlight());
    if (!a?.startPara) return "";
    return paragraphs(current().body)
      .slice(a.startPara - 1, a.endPara)
      .join("\n");
  }
  const unindexed = computed(() =>
    plan().items.filter(
      (i) => b().chapters[i.number - 1].agentPace?.key !== i.key,
    ),
  );
  function prepare(
    mode:
      | "index"
      | "chapter"
      | "next"
      | "book"
      | "resume"
      | "selection"
      | "workbench",
    section?: string,
  ) {
    if (busy() || !ready() || failed()) return;
    beforePreview();
    preview.set(null);
    message.set("");
    try {
      if (mode === "index") {
        const context = indexCursor(b(), studyHash);
        const jobs = unindexed().map((i) =>
          indexJob(b(), i.number, studyHash, context(i.number)),
        );
        if (!jobs.length) throw Error("章节卡已齐");
        const code = model("拆解", true);
        if (!code) throw Error("请在模型管理中配置 Agent 索引模型");
        preview.set({
          owner: b(),
          model: code,
          jobs,
          estimate:
            "Agent 索引 · 补建 " +
            jobs.length +
            " 章 · 每章最多读取 40000 个字符，完成后自动更新节奏图",
        });
        return;
      }
      const rows = (
        mode === "chapter"
          ? directory.rows().filter((r) => r.chapter === current())
          : mode === "selection"
            ? directory.selected()
            : mode === "resume"
              ? directory.resumable()
              : directory.next()
      ).slice(0, batchLimit);
      const jobs =
        mode === "workbench"
          ? [workbenchReportJob(b().name, plan(), data().promptEdits)]
          : mode === "book"
            ? [reportJob(plan(), section, data().promptEdits)]
            : rows.map((r) =>
                workbenchChapterJob(
                  b(),
                  r.chapter,
                  studyHash,
                  data().promptEdits,
                ),
              );
      if (!jobs.length) throw Error("没有待生成的章节卡");
      preview.set({
        owner: b(),
        model: model(jobs[0].task),
        jobs,
        estimate:
          mode === "book" || mode === "workbench"
            ? "仅使用第" + jobs[0].numbers!.join("、") + "章的分析结果"
            : selectionLabel(rows),
      });
    } catch (e) {
      message.set(e instanceof Error ? e.message : "请检查待拆解章节");
    }
  }
  async function confirm(approval?: object) {
    const batch = preview();
    if (!batch || batch.owner !== b() || busy() || !ready() || failed()) return;
    if (!batch.model.trim()) {
      message.set("请先填写本机模型名，再预览");
      return;
    }
    preview.set(null);
    if (batch.jobs[0].source && !batch.jobs[0].index) {
      directory.clear();
      // Show the result of this batch even if the previous chapter was already complete.
      if (!batch.jobs.some((job) => job.source === current()))
        selected.set(batch.jobs[0].source);
      bookmarks.set(b(), current());
    }
    const result = await tasks.start({ ...batch, approval }, current());
    if (result && b() === batch.owner && !running()) {
      message.set(batch.jobs[0].index && tasks.paused() ? "" : result.message);
      if (result.completedReport && open() && !pacingOpen())
        reportOpen.set(true);
    }
  }
  const label = (book: Book) => bookLabel(data(), book);
  const other = () => data().books.find((o) => o !== b() && o === compare());
  const ownStats = computed(() => pacing(b(), plan()));
  const otherStats = computed(() => {
    const ref = other();
    return ref ? pacing(ref, studyPlan(ref, studyHash)) : null;
  });
  const matched = computed(() => {
    const ref = otherStats();
    return ref ? comparePacing(ownStats(), ref) : [];
  });
  return {
    open,
    reportOpen,
    pacingOpen,
    showPacing,
    closePacing,
    processing,
    cliProgress: () => {
      const task = tasks.current(), chapter = processing();
      if (!task?.cli || task.indexing || !chapter) return;
      return {
        provider: task.cli,
        started: task.started(),
        number: task.owner.chapters.indexOf(chapter) + 1,
        queued: task.chapters.length - task.chapters.indexOf(chapter) - 1,
      };
    },
    continueChapter,
    repair: (abort:AbortController,progress:(text:string,committing?:boolean)=>void)=>{
      const prior=current();
      return repairStudy(session,disk,tasks,abort,progress,()=>{
        beforePreview();
        preview.set(null);
        directory.reset();
        selected.set(b().chapters.includes(prior)?prior:b().chapters[b().index]);
        highlight.set(0);
        page.set(0);
      });
    },
    removeChapter,
    removeRecipe,
    show,
    reset,
    view,
    change,
    plan,
    current,
    item,
    missing,
    choose,
    reference,
    details,
    fullText,
    highlight,
    indexSummary:tasks.indexSummary,
    pausedIndex:tasks.paused,
    controlIndex:(cancel:boolean)=>{
      if(busy()||preview())return;
      message.set("");
      void tasks.handlePause(cancel);
    },
    indexing: () => !!tasks.current()?.indexing,
    stopLabel: () => tasks.current()?.indexing
      ? "停止后续生成并丢弃本次返回"
      : tasks.current()?.report ? "停止生成报告" : "停止拆解",
    unindexed,
    prepare,
    preview,
    running,
    cancel,
    confirm,
    message: () => tasks.current()?.message() ?? (message() || tasks.notices().get(b()) || ""),
    notify: message.set,
    interrupt: tasks.interrupt,
    resumeOnLoad: (models: Promise<unknown>) =>
      tasks.resumeOnLoad(models, (owner) => preview()?.owner === owner),
    resumeAfterCancelledClose: tasks.resumeAfterCancelledClose,
    drainQueue: tasks.drainQueue,
    notices: tasks.notices,
    active: tasks.active,
    windows: tasks.windows,
    otherWindow: () => tasks.windows.elsewhere(b()),
    isRunning: (owner: Book) =>
      !!tasks.find(owner) || tasks.windows.elsewhere(owner),
    projects,
    directory,
    label,
    other,
    ownStats,
    otherStats,
    matched,
    page,
    compareWith: (book: Book) => {
      compare.set(book);
      page.set(0);
    },
  };
}
