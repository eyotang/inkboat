import { createOCRReview, type ProofEdits } from "./ocrReview";
import {type ScanResult,joinStudyPages,scanKind,scanLimit,scanTip} from "../core/studyScan";
import { isRemote } from "../core/providers";
import {submittedReferences} from "../core/agentMentions";
import { workbenchMarkdown, reportFilename } from "../core/studyMarkdown";
import { ChangedLibrary } from "../persistence/libraryLock";
import { inspectStudy, stageStudySource } from "../core/studyImport";
import { threadEvent } from "../core/threadGroups";
import type { RankingTools } from "./rankingTools";
import { decideMaterial } from "./materials";
import { decideCreation } from "./creationDraft";
import { createPiTrash } from "./piTrash";
import { createAttachments } from "./attachments";
import { createAgentBatch, type AgentBatches } from "./agentBatch";
import { createAgentCovers } from "./agentCovers";
import { createAgentTasks, type AgentTasks } from "./agentTasks";
import { createResearchTasks } from "./researchTasks";
import { newTurn } from "../core/agentTurns";
import { createPiHistory } from "./piHistory";
import { createJournal } from "./journal";
import { createBookAgent } from "./bookAgent";
import { createStudyTasks } from "./studyTasks";
import { createBreakdown } from "./breakdown";
import { historyText } from "../core/analysis";
import { historyProgress } from "../core/studyHistory";
import { studyPlan, claimStudy } from "../core/report";
import { createReport } from "./report";
import { IncompleteReply } from "../core/writing";
import { createContext } from "./context";
import { createThreads } from "./threads";
import { tagOf } from "../core/cards";
import { signal, effect, cleanup, type Signal } from "nsh";
import {
  readDocument,
  readStudyDocument,
  readStudyText,
  StudyDocumentError,
  documentLimit,
  documentLimitTip,
} from "../exchange/documents";
import { dialogue } from "../core/studio";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import type { Services } from "./ports";
import type { Run } from "../core/writing";
type Book = ReturnType<Session["b"]>;
type Mode = "拆解" | "全书报告" | "写作对话";
export function createStudio(
  session: Session,
  disk: Desktop,
  run: Services["runLocal"],
  defaultModel: (task: Mode, index?: boolean) => string,
  toolChat?: Services["toolChat"],
  rankings?: RankingTools,
  cover?: Services["cover"],
  writerModel?: () => string,
) {
  const { data, b, ready, edit, failed } = session;
  const hash = (s: string) => disk.fingerprint(s);
  // A background batch keeps its own book’s selection when the user switches books.
  const overrides = new WeakMap<Book, { analysis: Signal<string | null>; index: Signal<string | null> }>();
  function studyChoice(index = false, owner = b()) {
    let pair = overrides.get(owner);
    if (!pair) {
      pair = { analysis: signal<string | null>(null), index: signal<string | null>(null) };
      overrides.set(owner, pair);
    }
    return index ? pair.index : pair.analysis;
  }
  function model(task: Mode, index = false, owner = b()) {
    return task === "写作对话" ? defaultModel(task) :
      studyChoice(index, owner)() ?? defaultModel(task, index);
  }
  const studies = createStudyTasks(session, disk, run, model);
  const opened = signal(false),
    message = signal(""),
    busy = studies.busy,
    question = signal(""),
    thread = signal("");
  const studyRun = signal<{
    owner: Book;
    task: "拆解" | "全书报告";
    controller: AbortController;
  } | null>(null);
  cleanup(() => studyRun()?.controller.abort());
  const staged = signal<Book | null>(null);
  const studyFile = signal<Book | null>(null);
  const readingStudy = signal(false);
  const studyStep = signal({ name: "", stage: "", percent: 0, cancellable: true });
  const reusedStudy = signal(false);
  // Retry goes through the workspace, outside pick(). Keep the warning tied
  // to that import, never to the lifetime of a general-purpose toast.
  const pendingImport = signal<Book | null>(null);
  effect(() => {
    const project = pendingImport();
    if (project && (session.status() === "已保存" || !data().books.includes(project)))
      pendingImport.set(null);
  });
  const preview = signal<{
    owner: Book;
    source?: { title: string; body: string; studyId?: number };
    summaryKey?: string;
    model: string;
    task: Mode;
    text: string;
    thread: string;
    question: string;
  } | null>(null);
  const turns = () => b().runs.filter((r) => r.turn && !r.turn.removed);
  let inFlight: { owner: Book; id: string } | null = null;
  function unusedThread(): string {
    const ids = new Set(b().runs.map((r) => r.turn?.thread));
    for (const s of b().attachmentScopes ?? []) ids.add(s.thread);
    for (const t of b().researchTasks ?? []) ids.add(t.thread);
    for (const t of b().agentBatches ?? []) ids.add(t.thread);
    for (const t of b().agentCovers ?? []) ids.add(t.thread);
    for (const t of b().agentControls ?? []) ids.add(t.thread);
    if (inFlight?.owner === b()) ids.add(inFlight.id);
    if (thread()) ids.add(thread());
    for (const job of agent.jobs.items()) ids.add(job.id);
    let id = 1;
    while (ids.has(String(id))) id++;
    return String(id);
  }
  const threadId = (): string =>
    thread() ||
    turns()[0]?.turn?.thread ||
    b().attachmentScopes?.find(
      (s) => !b().runs.some((r) => r.turn?.thread === s.thread),
    )?.thread ||
    unusedThread();
  const timeline = createPiHistory(session, disk, threadId, busy, cancel);
  const attachments = createAttachments(
    session,
    disk,
    threadId,
    busy,
    cancel,
    thread,
  );
  const research = createResearchTasks(session, run, attachments);
  cleanup(research.dispose);
  const piTrash = createPiTrash(session, timeline, busy, attachments);
  const history = timeline.path;
  const threads = () => {
    const ordered = new Map<string, boolean>();
    for (const row of turns()) {
      const t = row.turn!;
      if (!ordered.has(t.thread)) ordered.set(t.thread, !!t.pinned);
    }
    return [...ordered.keys()].sort(
      (a, b) => Number(ordered.get(b)) - Number(ordered.get(a)),
    );
  };
  const directory = createThreads(session, busy, select, threadId, (id) => {
    agentBatch.interrupt(b(), id);
    agent.jobs.release(id);
  });
  const covers = createAgentCovers(session, cover, threadId);
  const agentBatch: AgentBatches = createAgentBatch(session, {
    send: (...args) => tasks.send(...args),
    stop: (owner, id, taskId) => agent.stopTask(owner, id, taskId),
  });
  const tasks: AgentTasks = createAgentTasks(
    session,
    threadId,
    research,
    agentBatch,
    covers,
    (owner, id, event) => !preview() && agent.platform(owner, id, event),
    (run) => history().includes(run),
  );
  const context = createContext(session, cancel, disk);
  const agent = createBookAgent(
    session,
    context,
    () => model("写作对话"),
    toolChat,
    question,
    thread,
    threadId,
    busy,
    message,
    timeline,
    directory.draftGroup,
    attachments,
    research,
    tasks,
    agentBatch,
    covers,
    () => defaultModel("拆解"),
    disk.pi,
    rankings,
    cover,
    () => {
      syncOwner();
      opened.set(true);
      message.set("已创建《" + b().name + "》，现在可以为新书写作");
    },
    writerModel,
  );
  async function startBatch(run: Run) {
    const owner = b(),
      id = threadId();
    if (
      !ready() ||
      failed() ||
      busy() ||
      preview() ||
      agent.preview() ||
      !run.batchGoals ||
      run.turn?.thread !== id ||
      run.turn.removed ||
      !history().includes(run)
    )
      return message.set("请重新核对当前会话和连写计划");
    if (model("写作对话") !== run.model)
      return message.set("请先恢复制定计划时的写作对话模型");
    if (
      question() ||
      context.file() ||
      context.skills.active() ||
      context.selected().length ||
      context.resources().length
    )
      return message.set("请先处理当前输入和所选资料，再开始连写");
    message.set("");
    tasks.message.set("");
    try {
      tasks.begin(owner, id);
      await agentBatch.start(owner, id, run.model, run.batchGoals, {
        anchor: run.time,
        styleSkill: run.batchStyle,
        scope: run.batchScope,
      });
    } catch (e) {
      if (owner === b() && id === threadId())
        message.set(e instanceof Error ? e.message : "连写未能开始");
    }
  }
  function cancel() {
    agent.cancel();
    preview.set(null);
  }
  const journal = createJournal(session, disk);
  const breakdown = createBreakdown(session, disk, studies, model, cancel);
  const report = createReport(disk, () => plan().markdown(), undefined, undefined, {
    owner: b,
    read: () => workbenchMarkdown(b(), plan()),
    name: () => reportFilename(b().name, new Date()),
  });
  const importReview = signal<{
    input: Book; records: Book[]; index: number; editable: boolean; finish: (choice: boolean | "edit") => void;
  } | null>(null);
  function reviewPage(index: number) {
    const row = importReview();
    if (row) importReview.set({ ...row, index });
  }
  cleanup(() => importReview()?.finish(false));
  let pickId = 0;
  const forceOCR=signal(false);
  const ocr = createOCRReview();
  let scanController:AbortController | undefined;
  cleanup(()=>scanController?.abort());
  function reset() {
    directory.clearDraft();
    timeline.reset();
    scanController?.abort();
    importReview()?.finish(false);
    pickId++;
    pendingImport.set(null);
    agent.cancel();
    breakdown.reset();
    journal.reset();
    report.close();
    context.reset();
    preview.set(null);
    question.set("");
    message.set("");
    tasks.message.set("");
    staged.set(null);
    studyFile.set(null);
    thread.set("");
  }
  let current: Book | undefined;
  function syncOwner() {
    if (current !== b()) {
      current = b();
      agent.release();
      directory.reset();
      reset();
      opened.set(false);
    }
  }
  effect(syncOwner);
  // A recovered snapshot contains new book objects. Do not classify the
  // short interval between saving and launching a new cover as a crash.
  const known = new WeakSet<Book>();
  effect(() => {
    if (!ready()) return;
    const books = [...data().books, ...data().trash.map((row) => row.book)];
    if (!books.some((owner) => !known.has(owner))) return;
    books.forEach((owner) => known.add(owner));
    covers.recover();
  });
  let available: Book | undefined,
    lastThread = "",
    lastLeaf: string | undefined;
  effect(() => {
    const owner = b(),
      id = threadId(),
      leaf = timeline.selected();
    const free =
      ready() &&
      !failed() &&
      tasks.mounted() > 0 &&
      !busy() &&
      !question() &&
      !preview() &&
      !agent.preview() &&
      !context.file() &&
      !context.skills.active() &&
      !context.selected().length &&
      !context.resources().length;
    if (!free) {
      available = undefined;
      return;
    }
    if (available === owner && lastThread === id && lastLeaf === leaf) return;
    available = owner;
    lastThread = id;
    lastLeaf = leaf;
    void Promise.resolve().then(() => {
      if (
        available === owner &&
        lastThread === id &&
        owner === b() &&
        threadId() === id
      )
        void agentBatch
          .retry(owner, id)
          .catch(() => tasks.message.set("请核对会话后继续连写"));
    });
  });
  function toggle() {
    agent.release();
    reset();
    opened.set(!opened());
  }
  function select(id: string) {
    if (id && b().runs.some((r) => r.turn?.thread === id && r.turn.removed)) {
      agent.jobs.release(id);
      return;
    }
    if (id === threadId() && agent.preview()?.pi) return;
    if (
      busy() &&
      !agent.preview()?.pi &&
      agent.jobs.items().some((row) => row.id === id)
    )
      return;
    if (id && !agent.hold()) return;
    reset();
    thread.set(
      id ||
        turns().find(
          (r) => !agent.jobs.items().some((job) => job.id === r.turn?.thread),
        )?.turn?.thread ||
        unusedThread(),
    );
    directory.group.set("");
    directory.cancelRename();
    if (id) agent.resume(id, directory.restoreGroup);
  }
  function chooseOwner(book: Book) {
    const index = data().books.indexOf(book);
    if (index < 0 || !ready() || failed() || busy() || book === b() || !session.canChangeBook()) return;
    edit(() => {
      data().index = index;
    });
    syncOwner();
    opened.set(true);
  }
  function discardFile() {
    scanController?.abort();
    importReview()?.finish(false);
    pickId++;
    pendingImport.set(null);
    studyFile.set(null);
    message.set("");
  }
  function cancelUpload() {
    if (!readingStudy() || !studyStep().cancellable) return;
    discardFile();
    readingStudy.set(false);
    message.set("已取消");
  }
  async function pick(forStudy = false, dropped?: string) {
    if (importReview() || (forStudy ? studies.foreground() : busy()) || !ready() || (forStudy && failed())) return;
    agent.cancel();
    if (forStudy) {
      pendingImport.set(null);
      reusedStudy.set(false);
      studyStep.set({
        name: "",
        stage: "正在本地解析章节结构...",
        percent: 0,
        cancellable: true,
      });
    }
    readingStudy.set(forStudy);
    busy.set(true);
    const source = b(),
      ticket = ++pickId;
    const destination = forStudy ? studyFile : staged;
    const valid = () =>
      ticket === pickId && ready() && source === b() && !failed();
    const yieldFrame = () =>
      new Promise<void>((resolve) => setTimeout(resolve, 16));
    destination.set(null);
    if (!forStudy) context.file.set(null);
    preview.set(null);
    message.set("");
    try {
      let name: string, bytes: Uint8Array;
      if (dropped !== undefined) {
        if (
          !forStudy ||
          !/^file:\/\/\//i.test(dropped) ||
          /[?#]|%2f|%5c/i.test(dropped)
        )
          throw Error();
        const path = decodeURIComponent(dropped.slice(7));
        name = path.slice(path.lastIndexOf("/") + 1);
        if (
          !/\.(txt|md|markdown|docx|epub|pdf|doc|png|jpg|jpeg|webp)$/i.test(name) ||
          /[\r\n\0\\]/.test(path) ||
          path.startsWith("//") ||
          path.split("/").some((part) => part === "." || part === "..")
        )
          throw Error();
        if ((await disk.droppedSize(path)) > documentLimit)
          throw Error(documentLimitTip);
        if (ticket !== pickId) return;
        studyStep.set({
          name,
          stage: "读取文本",
          percent: 0,
          cancellable: true,
        });
        bytes = await disk.readBytes(path);
      } else {
        const file = await disk.pick(documentLimit);
        if (!file || ticket !== pickId) return;
        if (!file.file) throw Error(documentLimitTip);
        if (forStudy && /\.(doc|png|jpg|jpeg|webp)$/i.test(file.name) &&
            (file.file.size ?? 0) > scanLimit) throw new StudyDocumentError(scanTip);
        if ((file.file.size ?? 0) > documentLimit)
          throw Error(documentLimitTip);
        name = file.name;
        if (forStudy)
          studyStep.set({
            name,
            stage: "读取文本",
            percent: 0,
            cancellable: true,
          });
        bytes = new Uint8Array(await file.file.arrayBuffer());
      }
      if (ticket !== pickId || !ready() || source !== b()) return;
      if (!forStudy) {
        staged.set(readDocument(name, bytes));
        return;
      }
      const progress = (stage: string, percent = 0, cancellable = true) =>
        studyStep.set({
          name:
            name + " (" + (bytes.byteLength / (1024 * 1024)).toFixed(1) + "MB)",
          stage,
          percent,
          cancellable,
        });
      progress("识别章节");
      await yieldFrame();
      if (!valid()) return;
      const kind=scanKind(name,bytes);
      const edits: ProofEdits = {};
      let recognized: ScanResult | undefined;
      const scan=async()=>{
        if (!disk.scanStudy) throw new StudyDocumentError("缺少本地识别工具，请转换为 TXT 或 DOCX 后重试");
        const controller=new AbortController();
        scanController=controller;
        progress(recognized ? "继续校对" : "正在本机提取正文");
        try{
          const result=recognized ?? await disk.scanStudy(kind,bytes,forceOCR(),controller.signal,
            (stage,n)=>{if(valid())progress(stage,n)});
          if(!valid())throw new StudyDocumentError("已取消");
          if (result.ocr) recognized = result;
          const {text,pages,ocr:count,blank}=result;
          const parsed = result.ocr
            ? await ocr.review(name,result,bytes,kind,hash,controller.signal,valid,edits)
            : readStudyText(name, result.review ? joinStudyPages(result.review.map(p => p.text)) : text, hash, "scan");
          if(!valid()) throw new StudyDocumentError("已取消");
          parsed.value.studyScan={pages,ocr:count,blank};
          return parsed;
        }finally{
          if(scanController===controller)scanController=undefined;
        }
      };
      let parsed = kind ? await scan() : readStudyDocument(name,bytes,hash);
      progress("检查已有书籍");
      await yieldFrame();
      if (!valid()) return;
      let check = inspectStudy(data().books, parsed.value, parsed.fingerprint);
      while (check.review.length) {
        const choice = await new Promise<boolean | "edit">(resolve => {
          const finish = (action: boolean | "edit") => {
            if (importReview()?.finish !== finish) return;
            importReview.set(null);
            resolve(action);
          };
          importReview.set({input: parsed.value, records: check.review, index: -1,
            editable: !!recognized && !!edits.values, finish});
        });
        if (!choice || !valid()) return;
        if (choice === true) break;
        if (!recognized || !edits.values) return;
        parsed = await scan();
        if (!valid()) return;
        check = inspectStudy(data().books, parsed.value, parsed.fingerprint);
      }
      const {value, fingerprint} = parsed;
      let existing = check.existing;
      const find = (books = data().books) => {
        const next = inspectStudy(books, value, fingerprint);
        if (next.review.some(row => !check.review.includes(row)) ||
            (check.existing && next.existing !== check.existing) ||
            (check.review.length && next.existing)) throw new ChangedLibrary();
        return next.existing;
      };
      if (!existing) {
        const revision = session.repo.current();
        let frame = -Infinity;
        for (const percent of stageStudySource(value, fingerprint)) {
          if (Date.now() - frame < 16) continue;
          progress("保存章节", percent);
          await yieldFrame();
          if (!valid()) return;
          frame = Date.now();
        }
        if (revision !== session.repo.current()) existing = find();
      }
      if (session.repo.guarded) {
        progress("完成导入", 100, false);
        try {
          const result = await session.repo.importStudy(data,value,find,next=>data.set(next),valid);
          const saved = await session.repo.drain();
          if (ticket !== pickId) return;
          if (saved.revision === session.repo.current() && (saved.primary === "failed" || saved.copy === "failed"))
            pendingImport.set(result.book);
          if (saved.primary !== "saved") return;
          if(data().books.includes(result.book)){
            reusedStudy.set(result.reused);
            studyFile.set(result.book);
          }
        } catch(error){
          if(ticket===pickId) message.set(error instanceof ChangedLibrary?error.message:"书库正在更新，未导入，请稍后重试");
        }
        return;
      }
      if (existing) {
        reusedStudy.set(true);
        studyFile.set(existing);
        return;
      }
      progress("完成导入", 100, false);
      edit(() => {
        data().books.push(value);
      });
      const saved = await session.repo.drain();
      if (ticket !== pickId) return;
      if (saved.revision === session.repo.current() && (saved.primary !== "saved" || saved.copy === "failed"))
        pendingImport.set(value);
      if (saved.primary !== "saved") return;
      if (data().books.includes(value)) studyFile.set(value);
    } catch (error) {
      if (ticket !== pickId) return;
      if (error instanceof StudyDocumentError) {
        message.set(error.message);
        return;
      }
      if (error instanceof Error && error.message === documentLimitTip) {
        message.set(documentLimitTip);
        return;
      }
      message.set(
        forStudy ? "无法读取文档，请检查文件完整性、文字编码和格式后重试" :
          "文档无法读取，请检查 UTF-8、UTF-16、GB18030 文本、DOCX 或 EPUB",
      );
    } finally {
      readingStudy.set(false);
      busy.set(false);
    }
  }
  function add() {
    const value = staged();
    if (!value || !ready() || failed() || busy() || !session.canChangeBook()) return;
    reset();
    edit(() => {
      // Attachments publish synchronously.
      Array.from(stageStudySource(value));
      data().index = data().books.push(value) - 1;
    });
    message.set("已另建拆解作品，原文件不变");
  }
  function openStudy(owner: Book) {
    const index = data().books.indexOf(owner);
    if (index < 0 || !ready() || failed() || studies.foreground()) return;
    if (owner !== b()) {
      if (!session.canChangeBook()) return;
      // Browsing another window's live queue must not rewrite its selection.
      if (studies.windows.observing()) data.set({...data(),index});
      else edit(() => { data().index = index; });
    }
    // Both synchronous and batched hosts must clear the previous book first.
    syncOwner();
    cancel();
    opened.set(true);
    breakdown.show();
  }
  function studyBooks() {
    return data().books.filter(
      (owner) =>
        owner.studySource ||
        owner.studyNotes ||
        owner.runs.some((r) => r.study) ||
        owner.chapters.some((c) => c.studyNotes || c.studyWork || c.pace),
    );
  }
  function studyProgress(owner: Book) {
    return historyProgress(
      owner, studyPlan(owner, hash), breakdown.directory.live(),
      studies.windows.elsewhere(owner),
    );
  }
  function plan() {
    return studyPlan(b(), hash);
  }
  function prepare(task: Mode) {
    if (!busy()) breakdown.cancel();
    agent.cancel();
    preview.set(null);
    message.set("");
    let text = "";
    let source, summaryKey;
    if (task === "写作对话") {
      if (!question().trim()) {
        message.set("请先输入本轮问题");
        return;
      }
      text = context.attach(dialogue(history(), threadId(), question()));
    } else {
      const x = plan();
      if (!x.count) {
        message.set("暂无可拆解的正文");
        return;
      }
      if (task === "全书报告" && x.left) {
        message.set("请先完成逐章拆解");
        return;
      }
      if (task === "拆解" && !x.left) {
        message.set("逐章拆解已完成，可汇总报告");
        return;
      }
      if (task === "拆解") source = x.left!.chapter;
      else summaryKey = x.summaryKey;
      text = task === "拆解" ? x.left!.text : x.summary;
      message.set("已拆解 " + x.done + " / " + x.count + " 章");
    }
    if (text.length > 60000) {
      message.set("本次输入超过 60000 字符，请分段处理");
      return;
    }
    preview.set({
      source,
      summaryKey,
      owner: b(),
      model: model(task),
      task,
      text,
      thread: threadId(),
      question: question(),
    });
  }
  async function confirm() {
    const p = preview();
    if (!p || p.owner !== b() || busy() || !ready() || failed()) return;
    if (!model(p.task).trim()) {
      message.set("请先填写本机模型名");
      return;
    }
    prepare(p.task);
    if (
      preview()?.source !== p.source ||
      preview()?.summaryKey !== p.summaryKey ||
      preview()?.model !== p.model ||
      preview()?.text !== p.text ||
      preview()?.thread !== p.thread
    ) {
      message.set("输入已变化，请重新核对");
      return;
    }
    const submitted = preview();
    const firstGroup = directory.draftGroup();
    const parent = timeline.selected();
    const controller = new AbortController();
    const guard = p.task === "写作对话" ? context.watchShared(controller) : undefined;
    let restore: (() => void) | undefined;
    if (p.task === "写作对话") {
      tasks.begin(p.owner, p.thread);
      thread.set(p.thread);
      inFlight = { owner: p.owner, id: p.thread };
      restore = context.consume();
    }
    // Chapter and report requests use manual cancellation instead of the
    // transport's default timeout. Keep the writing conversation unchanged.
    const study = p.task === "写作对话" ? null : {
      owner: p.owner,
      task: p.task,
      controller: new AbortController(),
    };
    studyRun.set(study);
    const signal = study?.controller.signal ?? (guard?.active ? controller.signal : undefined);
    busy.set(true);
    message.set("正在生成");
    try {
      const studyReview = study && isRemote(p.model) ? {
        label: "拆书 · 《" + p.owner.name + "》 · " + (p.source?.title || p.task),
        verify() {
          if (p.owner !== b() || !ready() || failed() || p.model !== model(p.task) ||
              p.text !== (p.source ? plan().left?.text : plan().summary))
            throw Error("拆书材料已变化，请重新预览");
        },
      } : undefined;
      guard?.verify();
      const r = await run(p.model, p.text, p.task, signal ? { signal, studyReview } : undefined);
      guard?.verify();
      signal?.throwIfAborted();
      if (!ready() || !data().books.includes(p.owner)) throw Error();
      if (p.task === "写作对话") {
        r.turn = newTurn(p.owner.runs, p.thread, p.question);
        r.turn.references=submittedReferences(p.text);
        if (firstGroup) r.turn.group = firstGroup;
      } else r.study = p.summaryKey ?? hash(p.text);
      if (
        p.source &&
        (!p.owner.chapters.includes(p.source as Book["chapters"][number]) ||
          JSON.stringify({ 章题: p.source.title, 正文: p.source.body }) !==
            p.text)
      )
        throw Error();
      const previous = session.repo.current();
      edit(() => {
        if (p.source) r.studyId = claimStudy(p.owner, p.source);
        p.owner.runs.unshift(r);
        if (r.turn) timeline.record(p.owner, r, p.thread, false, [], parent);
      });
      if (r.turn) {
        agent.jobs.advanced(p.owner, previous, session.repo.current());
        timeline.sync(p.owner, p.thread);
      }
      if (
        p.owner === b() &&
        threadId() === p.thread &&
        preview() === submitted
      ) {
        preview.set(null);
        if (p.task === "写作对话" && p.question === question()) {
          question.set("");
        }
      }
      if (p.owner === b() && threadId() === p.thread)
        message.set("结果已加入发起作品历史");
    } catch (error) {
      if (
        p.owner === b() &&
        threadId() === p.thread &&
        preview() === submitted
      ) {
        restore?.();
        if (signal?.aborted) {
          preview.set(null);
          message.set(guard ? "共享引用已失效，请重新预览" : p.task === "全书报告" ? "已停止生成全书报告" : "已停止拆解");
          return;
        }
        message.set(
          error instanceof IncompleteReply
            ? error.message
            : "未能生成，请检查模型后手动重试",
        );
      }
    } finally {
      guard?.release();
      studyRun.set(null);
      inFlight = null;
      busy.set(false);
    }
  }
  function retain(r: Run) {
    if (
      !b().runs.includes(r) ||
      r.applied ||
      r.turn?.removed ||
      r.turn?.material ||
      r.turn?.creation ||
      r.turn?.skill ||
      r.turn?.paused ||
      r.turn?.newChapter ||
      r.revision
    )
      return;
    edit(() => {
      b().cards.push({
        tag: r.turn ? tagOf(r.output) : undefined,
        kind: r.turn ? "灵感" : "参考",
        title:
          (threadEvent(r.turn)?.label || r.turn?.question)?.slice(0, 32) ||
          r.task,
        content: historyText(r),
        removed: false,
      });
      r.applied = true;
    });
  }
  return {
    agent,
    tasks,
    agentBatch,
    startBatch,
    covers,
    attachments,
    research,
    decideMaterial: (r: Run, fields?: unknown) => {
      if (busy() || !history().includes(r) || agent.preview() || preview())
        return "请先完成本轮对话，再处理资料候选";
      return decideMaterial(session, r, fields);
    },
    decideCreation: (r: Run, fields?: unknown) => {
      if (busy() || !history().includes(r) || agent.preview() || preview())
        return "请先完成本轮对话，再处理新书候选";
      if (
        fields !== undefined &&
        (question().trim() || context.file() || agent.jobs.items().length)
      )
        return "创建后会切换作品，请先处理当前输入、文件和其他等待中的对话";
      const error = decideCreation(session, r, fields);
      if (!error && fields !== undefined) {
        syncOwner();
        opened.set(true);
        message.set("已创建《" + b().name + "》，现在可以为新书写作");
      }
      return error;
    },
    timeline,
    piTrash,
    chooseOwner,
    previewTools: (pi = false) => {
      preview.set(null);
      agent.prepare(pi === true);
    },
    journal,
    report,
    breakdown,
    studyChoice,
    studyModel: (index = false) => model("拆解", index),
    studyLocked: studies.foreground,
    historyText,
    context,
    directory,
    opened,
    toggle,
    staged,
    studyFile,
    readingStudy,
    forceOCR,
    ocrReview: ocr.pending,
    importReview, reviewPage, pendingImport,
    studyStep,
    reusedStudy,
    cancelUpload,
    studyProgress,
    discardFile,
    studyBooks,
    openStudy,
    attachFile: () => {
      agent.cancel();
      preview.set(null);
      const project = staged();
      if (!project || context.file()) {
        context.file.set(null);
        return;
      }
      const content = project.chapters.map((c) => c.body).join("");
      if (content.length > 60000) {
        message.set("文件超过 60000 字符，请先分章拆解");
        return;
      }
      context.file.set({ name: project.name, content });
    },
    pick,
    add,
    prepare,
    confirm,
    busy,
    message,
    question,
    threads,
    history,
    historyFor: (id: string) => turns().find((r) => r.turn!.thread === id),
    select,
    threadId,
    newThread: () => select(unusedThread()),
    newGroupThread: (name: string) => {
      if (!busy() && directory.names().includes(name)) {
        select(unusedThread());
        directory.startIn(name);
      }
    },
    preview: () => (preview()?.owner === b() ? preview() : null),
    cancel,
    retain,
    studyTask: () => studyRun()?.owner === b() ? studyRun()?.task : undefined,
    stopStudy: () => {
      const active = studyRun();
      if (active?.owner === b()) active.controller.abort();
    },
    reports: () => b().runs.filter((r) => r.study),
  };
}
