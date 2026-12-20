import {createJournal} from "./journal";
import {createBookAgent} from "./bookAgent";
import {createBreakdown} from "./breakdown";
import {historyText} from "../core/analysis";
import {studyPlan,claimStudy} from "../core/report";
import {createReport} from "./report";
import { IncompleteReply } from "../core/writing";
import { createContext } from "./context";
import { createThreads } from "./threads";
import { tagOf } from "../core/cards";
import { signal, effect } from "nsh";
import { readDocument, documentLimit, documentLimitTip } from "../exchange/documents";
import { dialogue } from "../core/studio";
import { digest } from "../exchange/archive";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import type { Services } from "./ports";
import type { Run } from "../core/writing";
type Book = ReturnType<Session["b"]>;
type Mode = "拆解" | "全书报告" | "写作对话";
const hash = (s: string) => digest(new TextEncoder().encode(s));
export function createStudio(
  session: Session,
  disk: Desktop,
  run: Services["runLocal"],
  model: (task:Mode) => string,
  toolChat?:Services["toolChat"],
) {
  const { data, b, ready, edit, failed } = session;
  const opened = signal(false),
    message = signal(""),
    busy = signal(false),
    question = signal(""),
    thread = signal("");
  const staged = signal<Book | null>(null);
  const studyFile = signal<Book | null>(null);
  const preview = signal<{
    owner: Book;
    source?:{title:string;body:string;studyId?:number};
    summaryKey?:string;
    model:string;
    task: Mode;
    text: string;
    thread: string;
    question: string;
  } | null>(null);
  const turns = () => b().runs.filter((r) => r.turn && !r.turn.removed);
  let inFlight: { owner: Book; id: string } | null = null;
  function unusedThread() {
    const ids = new Set(b().runs.map((r) => r.turn?.thread));
    if (inFlight?.owner === b()) ids.add(inFlight.id);
    let id = 1;
    while (ids.has(String(id))) id++;
    return String(id);
  }
  const threadId = () => thread() || turns()[0]?.turn?.thread || unusedThread();
  const history = () => turns().filter((r) => r.turn?.thread === threadId());
  const threads = () => Array.from(new Set(turns().map((r) => r.turn!.thread)));
  const directory = createThreads(session, busy, select, threadId);
  const context = createContext(session, cancel);
  const agent=createBookAgent(session,context,()=>model("写作对话"),toolChat,question,thread,threadId,busy,message);
  function cancel(){agent.cancel();preview.set(null)}
  const journal=createJournal(session,disk);
  const breakdown=createBreakdown(session,disk,run,model,busy);
  const report=createReport(disk,()=>plan().markdown());
  let pickId = 0;
  function reset() {
    pickId++;
    agent.cancel();
    breakdown.reset();
    journal.reset();report.close();
    context.reset();
    preview.set(null);
    question.set("");
    message.set("");
    staged.set(null);
    studyFile.set(null);
    thread.set("");
  }
  let current: Book | undefined;
  function syncOwner() {
    if (current !== b()) {
      current = b();
      directory.reset();
      reset();
      opened.set(false);
    }
  }
  effect(syncOwner);
  function toggle() {
    reset();
    opened.set(!opened());
  }
  function select(id: string) {
    reset();
    thread.set(id);
    directory.group.set("");
  }
  function discardFile() {
    pickId++;
    studyFile.set(null);
    message.set("");
  }
  async function pick(forStudy = false) {
    if (busy() || !ready()) return;
    agent.cancel();
    busy.set(true);
    const source = b(), ticket = ++pickId;
    const destination = forStudy ? studyFile : staged;
    destination.set(null);
    if (!forStudy) context.file.set(null);
    preview.set(null);
    message.set("");
    try {
      const file = await disk.pick();
      if (!file?.file || ticket !== pickId) return;
      if ((file.file.size ?? 0) > documentLimit) throw Error(documentLimitTip);
      const bytes = new Uint8Array(await file.file.arrayBuffer());
      if (ticket !== pickId || !ready() || source !== b()) return;
      destination.set(readDocument(file.name, bytes));
    } catch (error) {
      if (ticket !== pickId) return;
      if (error instanceof Error && error.message === documentLimitTip) {
        message.set(documentLimitTip);
        return;
      }
      message.set("文档无法读取，请检查 UTF-8、带 BOM 的 UTF-16 文本、DOCX 或 EPUB");
    } finally {
      busy.set(false);
    }
  }
  function add(continueStudy = false) {
    const value = continueStudy ? studyFile() : staged();
    if (!value || !ready() || failed() || busy()) return;
    reset();
    edit(() => {
      value.studySource = true;
      data().index = data().books.push(value) - 1;
    });
    if (continueStudy) openStudy(value);
    message.set("已另建拆解作品，原文件不变");
  }
  function openStudy(owner: Book) {
    const index = data().books.indexOf(owner);
    if (index < 0 || !ready() || failed() || busy()) return;
    if (owner !== b()) edit(() => { data().index = index; });
    // Both synchronous and batched hosts must clear the previous book first.
    syncOwner();
    cancel();
    opened.set(true);
    breakdown.show();
  }
  function studyBooks() {
    return data().books.filter(owner =>
      owner.studySource || owner.studyNotes || owner.runs.some(r => r.study) ||
      owner.chapters.some(c => c.studyNotes || c.studyWork || c.pace)
    );
  }
  function plan(){return studyPlan(b(),hash)}
  function prepare(task: Mode) {
    agent.cancel();
    preview.set(null);
    message.set("");
    let text = "";
    let source,summaryKey;
    if (task === "写作对话") {
      if (!question().trim()) {
        message.set("请先输入本轮问题");
        return;
      }
      text = context.attach(dialogue(b().runs, threadId(), question()));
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
      if(task==="拆解")source=x.left!.chapter;else summaryKey=x.summaryKey;
      text = task === "拆解" ? x.left!.text : x.summary;
      message.set("已拆解 " + x.done + " / " + x.count + " 章");
    }
    if (text.length > 60000) {
      message.set("本次输入超过 60000 字符，请分段处理");
      return;
    }
    preview.set({
      source,summaryKey,owner: b(),
      model:model(task),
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
    if (preview()?.source!==p.source||preview()?.summaryKey!==p.summaryKey||preview()?.model !== p.model || preview()?.text !== p.text || preview()?.thread !== p.thread) {
      message.set("输入已变化，请重新核对");
      return;
    }
    const submitted = preview();
    let restore: (() => void) | undefined;
    if (p.task === "写作对话") {
      thread.set(p.thread);
      inFlight = { owner: p.owner, id: p.thread };
      restore = context.consume();
    }
    busy.set(true);
    message.set("正在生成");
    try {
      const r = await run(p.model, p.text, p.task);
      if (!ready() || !data().books.includes(p.owner)) throw Error();
      if (p.task === "写作对话")
        r.turn = {
          thread: p.thread,
          question: p.question,
          group: p.owner.runs.find((x) => x.turn?.thread === p.thread)?.turn
            ?.group,
        };
      else r.study = p.summaryKey??hash(p.text);
      if(p.source && (!p.owner.chapters.includes(p.source as Book["chapters"][number]) || JSON.stringify({章题:p.source.title,正文:p.source.body})!==p.text))throw Error();
      edit(() => {
        if(p.source)r.studyId=claimStudy(p.owner,p.source);
        p.owner.runs.unshift(r);
      });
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
        message.set(
          error instanceof IncompleteReply
            ? error.message
            : "未能生成，请检查模型后手动重试",
        );
      }
    } finally {
      inFlight = null;
      busy.set(false);
    }
  }
  function retain(r: Run) {
    if (!b().runs.includes(r) || r.applied || r.turn?.removed || r.revision) return;
    edit(() => {
      b().cards.push({
        tag: r.turn ? tagOf(r.output) : undefined,
        kind: r.turn ? "灵感" : "参考",
        title: r.turn?.question.slice(0, 32) || r.task,
        content: historyText(r),
        removed: false,
      });
      r.applied = true;
    });
  }
  return {
    agent,
    previewTools:()=>{preview.set(null);agent.prepare()},
    journal,report,breakdown,historyText,
    context,
    directory,
    opened,
    toggle,
    staged,
    studyFile,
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
    select,
    threadId,
    newThread: () => select(unusedThread()),
    preview: () => (preview()?.owner === b() ? preview() : null),
    cancel,
    retain,
    reports: () => b().runs.filter((r) => r.study),
  };
}
