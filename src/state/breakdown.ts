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
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
type Batch = { owner: Book; model: string; jobs: StudyJob[] };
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
  function prepare(mode: "chapter" | "next" | "book") {
    if (busy() || !ready() || failed()) return;
    preview.set(null);
    message.set("");
    try {
      const jobs =
        mode === "book"
          ? [reportJob(plan())]
          : mode === "chapter"
            ? [chapterJob(b(), current(), studyHash)]
            : missing()
                .slice(0, 5)
                .map((row) =>
                  chapterJob(b(), b().chapters[row.number - 1], studyHash),
                );
      if (!jobs.length) throw Error("没有待生成的章节卡");
      preview.set({ owner: b(), model: model(jobs[0].task), jobs });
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
    try {
      check();
      for (const job of batch.jobs) verifyJob(b(), job, studyHash);
      for (const job of batch.jobs) {
        check();
        verifyJob(b(), job, studyHash);
        message.set("正在生成 " + (done + 1) + " / " + batch.jobs.length);
        const answer = await run(batch.model, job.text, job.task);
        check();
        verifyJob(b(), job, studyHash);
        const output = readStudyAnswer(b(), job, answer.output);
        edit(() => addStudyAnswer(batch.owner, job, answer, output));
        done++;
        const saved = await repo.drain();
        if (saved.primary !== "saved" || saved.copy === "failed")
          throw Error("存档失败，已暂停，请先重试保存");
        check();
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
