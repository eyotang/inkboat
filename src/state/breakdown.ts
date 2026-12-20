import { signal, computed, type Signal } from "nsh";
import {
  chapterJob,
  reportJob,
  verifyJob,
  readStudyAnswer,
  addStudyAnswer,
  type StudyJob,
} from "../core/breakdown";
import { studyPlan } from "../core/report";
import { chapterText, paragraphs, reportText } from "../core/analysis";
import { pacing, comparePacing } from "../core/pacing";
import { bookLabel } from "../core/identity";
import { studyHash } from "../exchange/breakdown";
import { createProjects } from "./projects";
import { createStudyIndex } from "./studyIndex";
import { batchLimit, selectionLabel } from "../core/studyWork";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
type Batch = { owner: Book; model: string; jobs: StudyJob[]; estimate: string };
export function createBreakdown(
  session: Session,
  disk: Desktop,
  run: Services["runLocal"],
  model: (task: StudyJob["task"]) => string,
  busy: Signal<boolean>,
) {
  const { b, data, edit, repo, ready, failed } = session;
  const projects = createProjects(session, disk, busy);
  const open = signal(false),
    selected = signal<Chapter | null>(null),
    compare = signal<Book | null>(null);
  const view = signal<"章节卡" | "全书报告" | "节奏对比" | "项目交换">(
    "章节卡",
  );
  const message = signal(""),
    preview = signal<Batch | null>(null),
    running = signal(false),
    page = signal(0);
  const highlight = signal(0);
  let revision = 0;
  const plan = computed(() =>
    studyPlan(open() ? b() : { name: "", chapters: [], runs: [] }, studyHash),
  );
  const directory = createStudyIndex(session, plan, open, () =>
    preview.set(null),
  );
  const current = () =>
    b().chapters.find((c) => c === selected()) ?? b().chapters[0];
  const item = () => plan().items.find((row) => row.chapter === current());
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
    revision++;
    preview.set(null);
    if (running()) message.set("已取消，保留已完成的章节卡");
  }
  function reset() {
    cancel();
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
  function show() {
    selected.set(b().chapters[b().index] ?? null);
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
    selected.set(c);
    change("章节卡");
  }
  function reference() {
    const a = item()?.analysis?.outline.find((o) => o.id === highlight());
    if (!a?.startPara) return "";
    return paragraphs(current().body)
      .slice(a.startPara - 1, a.endPara)
      .join("\n");
  }
  function prepare(
    mode: "chapter" | "next" | "book" | "resume" | "selection",
    section?: string,
  ) {
    if (busy() || !ready() || failed()) return;
    preview.set(null);
    message.set("");
    try {
      const rows = (
        mode === "chapter"
          ? directory.rows().filter((r) => r.chapter === current())
          : mode === "selection"
            ? directory.selected()
            : mode === "resume"
              ? directory.resumable()
              : directory.rows().filter((r) => r.key && !r.done)
      ).slice(0, batchLimit);
      const jobs =
        mode === "book"
          ? [reportJob(plan(), section)]
          : rows.map((r) => chapterJob(b(), r.chapter, studyHash));
      if (!jobs.length) throw Error("没有待生成的章节卡");
      preview.set({
        owner: b(),
        model: model(jobs[0].task),
        jobs,
        estimate:
          mode === "book"
            ? "仅使用第" + jobs[0].numbers!.join("、") + "章的分析结果"
            : selectionLabel(rows),
      });
    } catch (e) {
      message.set(e instanceof Error ? e.message : "请检查待拆解章节");
    }
  }
  async function confirm() {
    const batch = preview();
    if (!batch || batch.owner !== b() || busy() || !ready() || failed()) return;
    if (!batch.model.trim()) {
      message.set("请先填写本机模型名，再预览");
      return;
    }
    const ticket = revision;
    const check = () => {
      if (
        ticket !== revision ||
        batch.owner !== b() ||
        !ready() ||
        failed() ||
        model(batch.jobs[0].task) !== batch.model
      )
        throw Error("作品、模型或存档状态已变化，请重新预览");
    };
    preview.set(null);
    running.set(true);
    busy.set(true);
    let done = 0;
    async function checkpoint() {
      const saved = await repo.drain();
      if (saved.primary !== "saved" || saved.copy === "failed")
        throw Error("存档失败，已暂停，请先重试保存");
      check();
    }
    try {
      check();
      for (const job of batch.jobs) verifyJob(b(), job, studyHash);
      if (batch.jobs[0].source) {
        edit(() => {
          for (const { source, key } of batch.jobs)
            if (source) source.studyWork = { key, state: "pending" };
        });
        directory.clear();
        await checkpoint();
      }
      for (const job of batch.jobs) {
        check();
        verifyJob(b(), job, studyHash);
        message.set("正在生成 " + (done + 1) + " / " + batch.jobs.length);
        let answer: Awaited<ReturnType<typeof run>>, output: string;
        let received = false;
        try {
          answer = await run(batch.model, job.text, job.task);
          received = true;
          check();
          verifyJob(b(), job, studyHash);
          output = readStudyAnswer(b(), job, answer.output);
        } catch (error) {
          check();
          verifyJob(b(), job, studyHash);
          const c = job.source;
          if (c) {
            edit(() => {
              c.studyWork = {
                key: job.key,
                state: received ? "invalid" : "unavailable",
              };
            });
            await checkpoint();
          }
          throw error;
        }
        edit(() => addStudyAnswer(batch.owner, job, answer, output));
        done++;
        await checkpoint();
      }
      message.set("已保存 " + done + " 份拆解结果");
    } catch (e) {
      if (ticket === revision)
        message.set(
          "已完成 " +
            done +
            " / " +
            batch.jobs.length +
            " · " +
            (e instanceof Error ? e.message : "生成失败，请重新预览"),
        );
    } finally {
      busy.set(false);
      running.set(false);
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
    prepare,
    preview,
    running,
    cancel,
    confirm,
    message,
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
