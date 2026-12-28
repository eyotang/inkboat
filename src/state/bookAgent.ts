import {submittedReferences} from "../core/agentMentions";
import type { AgentTasks, TaskControl, PlatformTurn } from "./agentTasks";
import type { AgentCovers } from "./agentCovers";
import type { AgentCoverTask } from "../core/agentCoverTask";
import type { createAgentBatch } from "./agentBatch";
import { chapterToolAllowed } from "../core/agentStep";
import { maxToolSteps } from "../core/agentLimits";
import type { Attachments, ReparseReview } from "./attachments";
import type { ResearchReview, ResearchTasks } from "./researchTasks";
import {
  scriptPreview,
  scriptReceipt,
  type ScriptReview,
} from "../core/skillScript";
import {
  previewPlans,
  commitPlans,
  type PlanReview,
} from "../core/chapterPlans";
import {
  prepareDecision,
  needsMaterials,
  pendingMaterials,
  type WritingDecision,
} from "./writingPreparation";
import { isRanking } from "../core/rankingTools";
import type { RankingReview, RankingTools } from "./rankingTools";
import type { MaterialDraft } from "../core/materialContract";
import { coverRequest, type CoverRequest } from "./coverRequest";
import { skillProposal, skillStamp } from "../core/skillTools";
import { studyHash } from "../exchange/breakdown";
import { entityReplacement } from "../core/materialRevision";
import {
  pinMaterial,
  prepareMaterial,
  prepareOutline,
  materialText,
} from "../core/materials";
import { parseCreationDraft, type CreationDraft } from "../core/creationDraft";
import { bookProposalText } from "./creationDraft";
import { resourceUsage } from "../core/resourceTools";
import { piJobs } from "./piJobs";
import { createPiTurn, type PiPort } from "../core/pi";
import type { PiHistory } from "./piHistory";
import type { PiResume } from "../core/piHistory";
import {
  proposedSkill,
  builtInSkills,
  type SkillProposal,
} from "../core/agentSkills";
import type { Run } from "../core/writing";
import { signal, cleanup, type Signal } from "nsh";
import { batchGoals } from "../core/queue";
import {
  brief,
  selectionReview,
  candidate,
  createRevisions,
  newChapterCandidate,
  replacement,
  replaceRun,
} from "./revisions";
import {
  answerAuthor,
  authorPrompt,
  type AuthorPrompt,
} from "../core/agentQuestions";
import { newTurn } from "../core/agentTurns";
import { memoryChange, type MemoryChange } from "../core/agentMemory";
import { commitMemory } from "./agentMemory";
import {
  executeBookTool,
  readsDirectory,
  type ToolReply,
  type ToolStep,
} from "../core/bookTools";
import { dialogue } from "../core/studio";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { createContext } from "./context";
type Book = ReturnType<Session["b"]>;
type Pending = {
  pi?: boolean;
  history?: PiResume["history"];
  parent?: string;
  owner: Book;
  model: string;
  writer: string;
  id: string;
  question: string;
  text: string;
  revision: number;
  checked?: number;
  terminal?: string;
  steps: ToolStep[];
  decisions: string[];
  repair?: string;
  cover?: CoverRequest;
  script?: { call: ToolStep["call"]; review: ScriptReview };
  reparse?: { call: ToolStep["call"]; review: ReparseReview };
  research?: ResearchReview;
  taskControl?: TaskControl;
  platform?: PlatformTurn;
  control?: "pause" | "end";
  preparation?: WritingDecision;
  receipts?: ToolStep[];
  plan?: { call: ToolStep["call"]; review: PlanReview };
  ranking?: { call: ToolStep["call"]; review: RankingReview };
  locating?: ReturnType<typeof selectionReview>;
  waiting?: { call: ToolStep["call"]; prompt: AuthorPrompt };
  memory?: { call: ToolStep["call"]; change: MemoryChange };
  inputTokens: number;
  outputTokens: number;
};
export function createBookAgent(
  session: Session,
  context: ReturnType<typeof createContext>,
  model: () => string,
  ask: Services["toolChat"],
  question: Signal<string>,
  thread: Signal<string>,
  threadId: () => string,
  busy: Signal<boolean>,
  message: Signal<string>,
  timeline: PiHistory,
  draftGroup: () => string,
  attachments: Attachments,
  research: ResearchTasks,
  tasks: AgentTasks,
  batch: ReturnType<typeof createAgentBatch>,
  covers: AgentCovers,
  studyModel: () => string,
  runtime?: PiPort,
  rankings?: RankingTools,
  cover?: Services["cover"],
  bookSaved?: () => void,
  writerModel = model,
) {
  const { ready, b, failed, edit, repo } = session;
  const preview = signal<Pending | null>(null);
  const jobs = piJobs<Pending>();
  // A background analysis can advance storage while a separate author
  // decision is open. valid() still rechecks the inputs and all read results.
  cleanup(
    tasks.onAdvance((from, to) => {
      const p = preview();
      if (p && (p.checked ?? p.revision) === from) p.checked = to;
      jobs.advanced(b(), from, to);
    }),
  );
  let request: AbortController | undefined;
  let scriptTicket: string | undefined;
  let reparsing: Pending | undefined;
  let turn: ReturnType<typeof createPiTurn> | undefined;
  const streaming = signal("");
  function stop() {
    turn?.close();
    turn = undefined;
    streaming.set("");
  }
  function interrupted(p?: Pending | null) {
    if (!p?.platform) return;
    const { platform } = p;
    if (platform.style && context.skills.active()?.name === platform.style)
      context.skills.clear();
    platform.interrupted?.();
    if (platform.kind === "chapter" && platform.valid())
      void batch
        .settle(p.owner, p.id, undefined, platform.valid)
        .catch(taskFailure);
  }
  function taskFailure(e: unknown) {
    tasks.message.set(
      e instanceof Error ? e.message : "任务进度未保存，请检查存档",
    );
  }
  function cancel() {
    const prior = preview();
    if (reparsing) {
      reparsing = undefined;
      busy.set(false);
    }
    if (scriptTicket) {
      runtime?.interrupt?.(scriptTicket);
      scriptTicket = undefined;
      busy.set(false);
    }
    preview()?.cover?.cancel();
    preview()?.ranking?.review.cancel();
    stop();
    if (request) busy.set(false);
    request?.abort();
    request = undefined;
    if (preview()) message.set("");
    preview.set(null);
    interrupted(prior);
  }
  function release() {
    cancel();
    jobs.release();
  }
  cleanup(release);
  function hold() {
    if (reparsing) return false;
    if (scriptTicket) {
      message.set("请先停止脚本或等待计算完成");
      return false;
    }
    const p = preview();
    if (p?.platform) {
      cancel();
      return true;
    }
    if (!p?.pi) return true;
    if (jobs.items().length >= 4) {
      message.set("请先完成或取消一个等待中的对话");
      return false;
    }
    p.ranking?.review.suspend();
    // No request was sent if we are still checking the durable file.
    if (request && !turn && !p.repair) {
      request.abort();
      request = undefined;
    }
    jobs.hold({
      pending: p,
      controller: request,
      turn,
      message: message(),
      stream: streaming(),
      restore: context.consume(),
      group: draftGroup(),
    });
    preview.set(null);
    request = undefined;
    turn = undefined;
    streaming.set("");
    busy.set(false);
    return true;
  }
  function resume(id: string, restoreGroup: (group: string) => void) {
    const job = jobs.take(id);
    if (!job) return;
    const p = job.pending;
    if (
      p.owner !== b() ||
      b().runs.some((row) => row.turn?.thread === id && row.turn.removed)
    ) {
      p.cover?.cancel();
      p.ranking?.review.cancel();
      job.controller?.abort();
      job.turn?.close();
      return;
    }
    if (p.parent) {
      const parent = timeline.rows().find((row) => row.pi?.id === p.parent);
      if (parent) timeline.choose(parent);
    }
    restoreGroup(job.group);
    job.restore();
    question.set(p.question);
    preview.set(p);
    turn = job.turn;
    request = job.controller;
    streaming.set(job.stream);
    busy.set(!!request);
    message.set(job.message);
    if (job.failed) {
      cancel();
      message.set("Pi 对话中断，输入已保留，请重新预览");
      return;
    }
    if (!verify(p)) return;
    if (job.reply) {
      streaming.set("");
      try {
        deliver(p, job.reply);
      } catch {
        cancel();
        message.set("Pi 对话未完成，请重新预览");
      }
      if (!preview()) stop();
    }
  }
  function prepare(pi = false, platform?: PlatformTurn) {
    if (busy() || !ready() || failed()) return;
    cancel();
    if (pi && jobs.items().length >= 4)
      return message.set("请先完成或取消一个等待中的对话");
    if (!ask || !model().trim()) return message.set("请先填写本机模型名");
    const prompt = platform?.text ?? question();
    if (!prompt.trim()) return message.set("请先输入本轮问题");
    const id = threadId();
    const history = pi && runtime ? timeline.resume()?.history : undefined;
    const text = context.attach(
      dialogue(
        history ? [] : timeline.path(),
        id,
        prompt + (platform ? "" : attachments.hint()),
      ),
    );
    if (text.length + (history ? JSON.stringify(history).length : 0) > 60000)
      return message.set("本次输入超过 60000 字符，请分段处理");
    if (pi && runtime) thread.set(id);
    message.set("");
    preview.set({
      pi: pi && !!runtime,
      history,
      parent: timeline.selected(),
      owner: b(),
      revision: repo.current(),
      id,
      text,
      model: model(),
      writer: writerModel(),
      question: prompt,
      platform,
      steps: [],
      decisions: [],
      inputTokens: 0,
      outputTokens: 0,
    });
  }
  function platform(owner: Book, id: string, event: PlatformTurn) {
    if (
      !ready() ||
      failed() ||
      b() !== owner ||
      threadId() !== id ||
      !event.valid() ||
      busy() ||
      preview() ||
      question() ||
      context.file() ||
      context.skills.active() ||
      context.selected().length ||
      context.resources().length ||
      jobs.items().some((row) => row.id === id)
    )
      return false;
    if (!ask || !event.model.trim() || event.model !== model())
      throw Error("写作对话模型已变更，请恢复发起任务时的模型");
    if (event.pi && !runtime) throw Error("请使用支持 Pi 的版本继续这次任务");
    if (event.style) {
      const item = [
        ...context.skills.list(),
        ...context.skills.builtins(),
      ].find((s) => s.name === event.style && s.enabled);
      if (!item) throw Error("请先恢复连写时选择的技能");
      context.skills.restore(item);
    }
    prepare(event.pi, event);
    if (preview()?.platform !== event) {
      if (event.style) context.skills.clear();
      throw Error(message() || "本轮对话无法启动");
    }
    void confirm();
    return true;
  }
  function canResume() {
    return (
      ready() &&
      !failed() &&
      !busy() &&
      !preview() &&
      !question() &&
      !context.file() &&
      !context.selected().length &&
      !context.resources().length &&
      !context.skills.active() &&
      tasks.phase(b(), threadId()).state === "paused"
    );
  }
  function pauseWork() {
    const p = preview();
    if (!p || !busy() || p.owner !== b() || p.id !== threadId()) return;
    const task = !!p.platform;
    // Invalidate the platform dispatch before cancelling the transport. A
    // late answer must not turn a paused chapter into a missing delivery.
    if (!p.script && !p.reparse && !p.taskControl)
      tasks.hold(p.owner, p.id, "pause");
    if (preview() === p) cancel();
    message.set(task ? "已暂停本轮写作" : "已停止当前工作，输入已保留");
  }
  async function resumeWork() {
    if (!canResume()) return;
    const owner = b(),
      id = threadId(),
      state = tasks.phase(owner, id);
    message.set("");
    try {
      const again = await tasks.resumeWork(owner, id, state.revision);
      if (
        again &&
        b() === owner &&
        threadId() === id &&
        !busy() &&
        !preview() &&
        !question()
      ) {
        question.set("继续刚才暂停的工作。");
        prepare(!!runtime);
      }
    } catch (e) {
      taskFailure(e);
    }
  }
  function stopTask(owner: Book, id: string, taskId: string) {
    const p = preview();
    if (p?.owner === owner && p.id === id && p.platform?.id === taskId)
      cancel();
  }
  function locate(p: Pending, call: ToolStep["call"]) {
    return selectionReview(
      p.owner,
      p.revision,
      p.steps,
      call,
      p.question,
      p.id,
      context.cards(),
      timeline.path(),
    );
  }
  function choosePassage(
    choice: ReturnType<typeof selectionReview>,
    occurrence: number,
  ) {
    const p = preview();
    if (!p || p.locating !== choice || busy() || !verify(p)) return;
    try {
      const current = locate(p, choice.call);
      if (
        current.text !== choice.text ||
        current.version !== choice.version ||
        current.selection !== choice.selection
      )
        throw Error("选段已变化，请重新读取。");
      const call = {
        ...choice.call,
        position: { occurrence, version: current.version },
      };
      const result = resultFor(p, call);
      preview.set({
        ...p,
        locating: undefined,
        steps: [...p.steps, { call, result }],
      });
      message.set("确认后单独生成候选，原章不变");
    } catch (error) {
      cancel();
      message.set(
        error instanceof Error ? error.message : "选段已变化，请重新读取。",
      );
    }
  }
  function reselect() {
    const p = preview(),
      call = p?.steps.at(-1)?.call;
    if (!p || !call?.position || busy() || !verify(p)) return;
    const previous = { ...p, steps: p.steps.slice(0, -1) };
    const locating = locate(previous, { ...call, position: undefined });
    preview.set({ ...previous, locating });
    message.set("");
  }
  function resultFor(p: Pending, call: ToolStep["call"]) {
    if (call.name === "read_breakdown") {
      const result = research.read(p.owner, p.id, call.args);
      if (result !== undefined) return result;
      if (call.args.attachmentId) return attachments.read(call.args);
    }
    if (call.name === "write_prose") {
      const text = brief(
        p.owner,
        p.revision,
        p.steps,
        call,
        p.question,
        p.id,
        context.cards(),
        timeline.path(),
      );
      const skill = context.skills.active();
      if (
        call.args.skillName !== undefined &&
        skill?.name !== call.args.skillName
      )
        throw Error("请先选择对应写作技能");
      return !p.decisions.length && !skill
        ? text
        : JSON.stringify({
            ...JSON.parse(text),
            作者决定: p.decisions,
            技能: skill ? { 名称: skill.name, 正文: skill.body } : undefined,
          });
    }
    const result = executeBookTool(
      call.name === "read_book"
        ? { ...p.owner, runs: timeline.path() }
        : p.owner,
      call.name === "read_references" ||
        (call.name === "read_book" && call.args.view === "references")
        ? context.materialCards()
        : context.cards(),
      call,
      p.revision,
      p.id,
      session.data().authorMemories,
      context.catalog.locked() ? [] : context.catalog.rows(),
      session.data().books,
      studyHash,
      context.skills.active(),
    );
    if (call.name === "read_book" && call.args.view === "state") {
      const entries = tasks
        .views(p.owner, p.id)
        .slice(0, 20)
        .map((t) => ({
          taskId: t.id,
          kind: t.kind,
          title: t.title,
          scope: t.scope,
          status: t.status,
          statusText: t.statusLabel,
        }));
      if (entries.length)
        return JSON.stringify({ ...JSON.parse(result), tasks: entries });
    }
    return result;
  }
  function valid(p: Pending) {
    return (
      ready() &&
      !failed() &&
      b() === p.owner &&
      p.id === threadId() &&
      p.model === model() &&
      (p.steps.at(-1)?.call.name !== "write_prose" ||
        p.writer === writerModel()) &&
      (p.platform
        ? !question() && p.platform.valid()
        : question() === p.question) &&
      (p.checked ?? p.revision) === repo.current() &&
      p.parent === timeline.selected() &&
      p.text ===
        context.attach(
          dialogue(
            p.history ? [] : timeline.path(),
            p.id,
            p.question + (p.platform ? "" : attachments.hint()),
          ),
        ) &&
      p.steps.every(
        (s) =>
          p.receipts?.includes(s) ||
          isRanking(s.call.name) ||
          s.call.name === "ask_author" ||
          s.call.name === "remember_memory" ||
          s.call.name === "forget_memory" ||
          s.result === resultFor(p, s.call),
      )
    );
  }
  function verify(p: Pending) {
    try {
      if (preview() === p && valid(p)) return true;
    } catch {
      /* Reject an invalidated chapter or resource. */
    }
    cancel();
    message.set("作品或问题已变化，请重新预览");
    return false;
  }
  function finish(
    p: Pending,
    output: string,
    options: {
      draft?: ReturnType<typeof candidate>;
      goals?: string[];
      creation?: CreationDraft;
      material?: MaterialDraft;
      plan?: Pending["plan"];
      cover?: AgentCoverTask;
      batchScope?: string;
      skill?: SkillProposal;
      newChapter?: ReturnType<typeof newChapterCandidate>["newChapter"];
      update?: ReturnType<typeof replacement>;
      paused?: boolean;
    } = {},
  ) {
    const { draft, goals, skill, paused } = options;
    const version = repo.current();
    const firstGroup = draftGroup();
    stop();
    thread.set(p.id);
    edit(() => {
      if (options.update) {
        const updated = options.update.next.turn?.material;
        if (updated) pinMaterial(p.owner, context.materialCards(), updated);
        const log = resourceUsage(p.steps);
        if (log) options.update.next.resourceUsage = log;
        return replaceRun(p.owner, options.update.prior, options.update.next);
      }
      if (options.cover) (p.owner.agentCovers ??= []).unshift(options.cover);
      p.platform?.recorded?.();
      if (options.material)
        pinMaterial(p.owner, context.materialCards(), options.material);
      if (options.plan)
        commitPlans(
          p.owner,
          context.materialCards(),
          options.plan.call.args,
          options.plan.review,
        );
      if (draft?.plan) {
        const previous = draft.chapter.prosePlan;
        draft.chapter.prosePlan = {
          summary: draft.plan.summary,
          detail: previous?.detail ?? "",
          expanded: previous?.expanded ?? false,
          planMeta: previous?.planMeta ?? {
            source: "agent",
            beats: draft.plan.beats,
            characters: [],
          },
        };
      }
      if (draft) draft.chapter.agentKey = draft.revision.key;
      p.owner.runs.unshift({
        task: "写作对话",
        resourceUsage: resourceUsage(p.steps),
        model: p.steps.at(-1)?.call.name === "write_prose" ? p.writer : p.model,
        revision: draft?.revision,
        batchGoals: goals,
        batchScope: options.batchScope,
        batchStyle: goals ? context.skills.active()?.name : undefined,
        agentMode: p.pi ? "pi" : "tools",
        agentTaskId:
          options.cover?.id ??
          (!p.research?.action ? p.research?.task.id : undefined),
        output,
        applied: false,
        time: Date.now(),
        inputTokens: p.inputTokens,
        outputTokens: p.outputTokens,
        turn: {
          ...newTurn(p.owner.runs, p.id, p.question, p.decisions),
          references:submittedReferences(p.text),
          event: p.platform?.event,
          ...(firstGroup ? { group: firstGroup } : {}),
          skill,
          creation: options.creation,
          material: options.material,
          newChapter: options.newChapter,
          paused,
        },
      });
      timeline.record(
        p.owner,
        p.owner.runs[0],
        p.id,
        !!p.pi,
        p.steps
          .map((s) => s.call.name)
          .concat(p.terminal ? [p.terminal as ToolStep["call"]["name"]] : []),
        p.parent,
      );
    });
    if (
      !options.update &&
      !draft &&
      !goals &&
      !skill &&
      !options.cover &&
      !options.plan &&
      !options.creation &&
      !options.material &&
      !options.newChapter &&
      !paused
    )
      jobs.advanced(p.owner, version, repo.current());
    const run = options.update?.next ?? p.owner.runs[0];
    timeline.sync(p.owner, p.id);
    context.consume();
    preview.set(null);
    if (!p.platform) question.set("");
    if (
      p.platform?.kind === "chapter" ||
      (!p.platform && (run.turn?.newChapter || run.revision))
    )
      void batch
        .settle(p.owner, p.id, run, p.platform?.valid)
        .catch(taskFailure);
  }
  function respond(
    prompt: AuthorPrompt,
    indices: number[],
    body: string,
    action: "continue" | "pause",
  ) {
    const p = preview();
    if (!p?.waiting || p.waiting.prompt !== prompt || busy() || !verify(p))
      return;
    const { result, record } = answerAuthor(prompt, indices, body, action);
    const next = {
      ...p,
      waiting: undefined,
      decisions: [...p.decisions, record],
      steps: [...p.steps, { call: p.waiting.call, result }],
    };
    if (action === "pause") {
      finish(next, "已暂停，等待你继续。", { paused: true });
      tasks.hold(p.owner, p.id, "pause", true);
      message.set("回答已存入本书对话，尚未回传");
    } else {
      preview.set(next);
      message.set("请核对回答，确认后才回传");
    }
  }
  function decideMemory(change: MemoryChange, approve: boolean) {
    const p = preview();
    if (!p?.memory || p.memory.change !== change || busy() || !verify(p))
      return;
    const { call } = p.memory;
    let result = JSON.stringify({ cancelled: true });
    if (approve) {
      try {
        result = commitMemory(session, p.owner, change, p.id);
      } catch {
        cancel();
        message.set("记忆保存失败，请重新读取后确认");
        return;
      }
    }
    const status = !approve
      ? "记忆未改变"
      : change.deleting
        ? "已忘记这条记忆"
        : "已保存记忆";
    const next = {
      ...p,
      revision: repo.current(),
      checked: undefined,
      memory: undefined,
      steps: [...p.steps, { call, result }],
    };
    // Pi replays all earlier results. Never repeat superseded or forgotten text.
    if (approve && (change.old || !valid(next))) {
      cancel();
      question.set("");
      context.consume();
      message.set(status + "，本轮已结束，未回传旧内容");
      return;
    }
    preview.set(next);
    message.set(status + "，核对后可继续回传");
  }
  const outgoing = (p: Pending) =>
    p.repair
      ? JSON.stringify({ ...JSON.parse(p.text), 平台交付检查: p.repair })
      : p.text;
  // Pi's agent_before_settle check is explicit here. Retry only the
  // missing delivery, once, after the author has reviewed the request.
  function missingDraft(
    p: Pending,
    reply: ToolReply,
    inputTokens: number,
    outputTokens: number,
  ) {
    if (p.steps.at(-1)?.call.name === "write_prose") return false;
    const reads = p.steps.filter(
      (s) =>
        s.call.name === "read_chapter" && s.call.args.purpose === "revision",
    );
    if (!reads.length) return false;
    if (p.repair) {
      if (
        "call" in reply &&
        reply.call.name === "write_prose" &&
        reply.call.args.chapterId === reads[0].call.args.chapterId
      )
        return false;
      preview.set(null);
      message.set(
        "模型未提交可采用的修改候选，正式正文没有改变。请重试本次改稿。",
      );
      return true;
    }
    if (!("answer" in reply)) return false;
    if (p.steps.length >= maxToolSteps || reads.length !== 1) {
      preview.set(null);
      message.set("未交付改稿候选，正文未改动。请单独指定一章重试。");
      return true;
    }
    const target = {
      chapterId: reads[0].call.args.chapterId,
      baseVersion: p.revision,
    };
    const repair =
      "你将本章的读取用途声明为 revision，但尚未提交改稿候选。请只调用 write_prose 提交对应修改候选，由作者决定是否采用。章节与读取版本 " +
      JSON.stringify(target);
    preview.set({ ...p, inputTokens, outputTokens, repair });
    message.set("模型只返回了聊天内容。核对后可要求补交一次，正式正文不变。");
    return true;
  }
  async function confirm() {
    const p = preview();
    if (
      !p ||
      !ask ||
      busy() ||
      p.locating ||
      p.waiting ||
      p.memory ||
      p.ranking ||
      p.plan ||
      p.preparation ||
      p.control ||
      p.script ||
      p.reparse ||
      p.research ||
      p.taskControl ||
      p.cover ||
      !verify(p)
    )
      return;
    const controller = new AbortController();
    request = controller;
    const guard = context.watchShared(controller);
    const timeout = setTimeout(() => controller.abort(), 90000);
    busy.set(true);
    message.set("正在请求所选模型");
    try {
      if (!p.platform && !p.steps.length && !p.repair) {
        const file=attachments.pendingPublication();
        if(file){
          message.set("正在保存到拆书工作台");
          const original=repo.current();
          const current=()=>request===controller&&!controller.signal.aborted&&preview()===p;
          const stamp=await attachments.publish(file,attachments.view(file).revision,current);
          if(!current())return;
          jobs.advanced(p.owner,original,stamp);
          p.revision=stamp;
          p.checked=stamp;
          if(!verify(p))return;
          message.set("正在请求所选模型");
        }
        tasks.begin(p.owner, p.id);
      }
      const drafting = p.steps.at(-1)?.call.name === "write_prose";
      if (drafting || p.repair) stop();
      if (p.pi && runtime && p.history && !turn && !drafting && !p.repair) {
        const resume = await timeline.load(
          () => request === controller && !controller.signal.aborted,
        );
        if (request !== controller || !verify(p)) return;
        if (
          !resume ||
          JSON.stringify(resume.history) !== JSON.stringify(p.history)
        )
          throw Error();
        turn = createPiTurn(runtime, resume);
      }
      // Drafting uses a clean Pi context. A missing delivery gets the same
      // one-shot, separately reviewed repair as the direct transport.
      const pi =
        p.pi && runtime && (!p.repair || drafting)
          ? {
              turn: (turn ??= createPiTurn(runtime)),
              progress: (value: string) => {
                if (request === controller && !controller.signal.aborted)
                  streaming.set(value);
                else jobs.update(controller, value);
              },
            }
          : undefined;
      guard.verify();
      const reply = await ask(
        drafting ? p.writer : p.model,
        outgoing(p),
        p.steps,
        controller.signal,
        undefined,
        pi,
      );
      guard.verify();
      if (request !== controller) return jobs.settle(controller, reply);
      if (controller.signal.aborted || !valid(p)) throw Error();
      deliver(p, reply);
    } catch {
      if (request !== controller) return jobs.settle(controller);
      if (request === controller) {
        stop();
        preview.set(null);
        interrupted(p);
        message.set(
          p.pi
            ? "Pi 对话未完成，请检查模型连接和运行环境。未写入历史。"
            : "工具对话未完成，未写入历史",
        );
      }
    } finally {
      guard.release();
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        streaming.set("");
        if (!preview()) stop();
        busy.set(false);
        const next = preview();
        if (
          p.platform &&
          next &&
          next !== p &&
          next.platform === p.platform &&
          next.steps.length > p.steps.length &&
          !next.locating &&
          !next.waiting &&
          !next.preparation &&
          !next.control
        ) {
          // Allow cancellation between model requests.
          void Promise.resolve().then(() => {
            if (preview() === next && !busy()) void confirm();
          });
        }
      }
    }
  }
  function deliver(p: Pending, reply: ToolReply) {
    const inputTokens = p.inputTokens + reply.inputTokens,
      outputTokens = p.outputTokens + reply.outputTokens;
    if (p.platform && "call" in reply) {
      const permitted =
        p.platform.kind === "chapter"
          ? chapterToolAllowed(p.owner, p.steps, reply.call)
          : p.platform.event.kind === "breakdown_completed" &&
            reply.call.name === "read_breakdown" &&
            reply.call.args.taskId === p.platform.id &&
            !reply.call.args.includeSource;
      if (p.steps.length >= maxToolSteps || !permitted)
        throw Error("本轮任务不允许该工具");
    }
    if (!p.platform && missingDraft(p, reply, inputTokens, outputTokens))
      return;
    if ("call" in reply && reply.call.name === "reparse_book_attachment") {
      try {
        const review = attachments.prepare(reply.call.args);
        preview.set({
          ...p,
          inputTokens,
          outputTokens,
          reparse: { call: reply.call, review },
        });
        message.set("");
      } catch (error) {
        cancel();
        message.set(
          error instanceof Error ? error.message : "无法重新识别附件目录",
        );
      }
      return;
    }
    if (
      "call" in reply &&
      ["run_breakdown", "run_distillation", "control_task"].includes(
        reply.call.name,
      )
    ) {
      const { name, args } = reply.call;
      try {
        if (
          name !== "control_task" &&
          !p.steps.some(
            ({ call }) =>
              (call.name === "read_breakdown" ||
                call.name === "reparse_book_attachment") &&
              call.args.projectId === args.projectId &&
              call.args.attachmentId === args.attachmentId &&
              !call.args.chapterId &&
              !call.args.chapterNo &&
              !call.args.taskId,
          )
        )
          throw Error("请先读取对应的参考书目录，再确认章节范围");
        if (
          name === "control_task" &&
          !String(args.taskId).startsWith("research-")
        ) {
          const taskControl = tasks.prepare(
            p.owner,
            p.id,
            String(args.taskId),
            args.action as TaskControl["action"],
          );
          preview.set({
            ...p,
            inputTokens,
            outputTokens,
            taskControl,
            terminal: name,
          });
          message.set("");
          return;
        }
        const review = research.prepare(
          p.owner,
          p.id,
          studyModel(),
          name,
          args,
        );
        preview.set({
          ...p,
          inputTokens,
          outputTokens,
          research: review,
          terminal: name,
        });
        message.set("");
      } catch (error) {
        cancel();
        message.set(
          error instanceof Error ? error.message : "研究任务无法启动",
        );
      }
      return;
    }
    if ("call" in reply && reply.call.name === "run_skill_script") {
      try {
        const review = scriptPreview(context.skills.active(), reply.call.args);
        if (!runtime?.calculate || !runtime.interrupt)
          throw Error("技能脚本需要带计算模块的 macOS 版砚舟");
        preview.set({
          ...p,
          inputTokens,
          outputTokens,
          script: { call: reply.call, review },
        });
        message.set("");
      } catch (error) {
        cancel();
        message.set(error instanceof Error ? error.message : "技能脚本不可用");
      }
      return;
    }
    if (
      "call" in reply &&
      [
        "save_creation_draft",
        "save_outline_draft",
        "plan_chapters",
        "save_draft",
        "save_new_chapter_draft",
        "run_batch",
      ].includes(reply.call.name)
    )
      p = { ...p, terminal: reply.call.name };
    if ("call" in reply && reply.call.name === "make_cover") {
      if (
        !p.steps.some(
          (s) =>
            s.call.name === "read_book" &&
            (s.call.args.view === undefined || s.call.args.view === "info"),
        )
      )
        throw Error("请先读取作品信息");
      const next: Pending = {
        ...p,
        inputTokens,
        outputTokens,
        terminal: "make_cover",
      };
      next.cover = coverRequest(
        reply.call.args,
        cover,
        () => preview() === next && !busy() && verify(next),
      );
      preview.set(next);
      message.set("");
      return;
    }
    if ("call" in reply && reply.call.name === "control_session") {
      preview.set({
        ...p,
        inputTokens,
        outputTokens,
        terminal: "control_session",
        control: reply.call.args.action as "pause" | "end",
      });
      message.set("");
      return;
    }
    if ("call" in reply && needsMaterials(session, reply.call)) {
      const call = reply.call,
        path = timeline.path();
      if (
        call.name !== "prepare_writing" &&
        call.name !== "confirm_materials"
      ) {
        if (pendingMaterials(path, p.id).length) {
          cancel();
          message.set("有尚未决定的作品资料，请先确认或搁置候选，再继续写作");
          return;
        }
      } else
        try {
          const decision = prepareDecision(session, path, p.id, call);
          if (decision?.kind === "empty") {
            const step = {
              call,
              result: JSON.stringify({
                ready: true,
                adopted: [],
                status: "当前对话没有待确认的作品资料",
              }),
            };
            preview.set({
              ...p,
              inputTokens,
              outputTokens,
              steps: [...p.steps, step],
              receipts: [...(p.receipts ?? []), step],
            });
            message.set("当前对话没有待确认的作品资料");
            return;
          }
          if (decision) {
            preview.set({
              ...p,
              inputTokens,
              outputTokens,
              preparation: decision,
            });
            message.set("");
            return;
          }
        } catch (e) {
          cancel();
          message.set(e instanceof Error ? e.message : "资料未采用");
          return;
        }
    }
    if ("call" in reply && reply.call.name === "plan_chapters") {
      try {
        if (!p.steps.some((s) => readsDirectory(s.call)))
          throw Error("请先读取目录，确定目标分卷");
        const review = previewPlans(
          p.owner,
          context.materialCards(),
          reply.call.args,
        );
        preview.set({
          ...p,
          inputTokens,
          outputTokens,
          plan: { call: reply.call, review },
        });
        message.set("");
      } catch (e) {
        cancel();
        message.set(e instanceof Error ? e.message : "章纲未写入");
      }
      return;
    }
    if ("call" in reply && isRanking(reply.call.name)) {
      if (!rankings) throw Error();
      const next: Pending = { ...p, inputTokens, outputTokens };
      next.ranking = {
        call: reply.call,
        review: rankings.start(
          reply.call,
          p.question,
          p.id,
          () => preview() === next && valid(next),
          p.steps,
        ),
      };
      preview.set(next);
      message.set("");
      return;
    }
    if (
      "call" in reply &&
      reply.call.name === "save_creation_draft" &&
      reply.call.args.draftId
    ) {
      const current = { ...p, inputTokens, outputTokens };
      const update = entityReplacement(
        p.owner,
        context.materialCards(),
        p.id,
        p.steps,
        reply.call,
        current,
        timeline.path(),
      );
      finish(current, update.next.output, { update });
      message.set("候选已更新，正式作品和资料未改动");
      return;
    }
    if (
      "call" in reply &&
      (reply.call.name === "save_outline_draft" ||
        (reply.call.name === "save_creation_draft" &&
          reply.call.args.entity !== "book"))
    ) {
      const create =
        reply.call.name === "save_outline_draft"
          ? prepareOutline
          : prepareMaterial;
      const material = create(
        p.owner,
        context.materialCards(),
        reply.call.args,
        p.steps,
      );
      finish({ ...p, inputTokens, outputTokens }, materialText(material), {
        material,
      });
      message.set("已保存资料候选，采用后写入作品");
      return;
    }
    if ("call" in reply && reply.call.name === "save_creation_draft") {
      const creation = parseCreationDraft(reply.call.args);
      finish({ ...p, inputTokens, outputTokens }, bookProposalText(creation), {
        creation,
      });
      message.set("新书候选已保存，确认采用后创建作品");
      return;
    }
    const prior = p.steps.at(-1)?.call;
    if (
      "answer" in reply &&
      prior?.name === "write_prose" &&
      prior.args.standalone
    ) {
      finish({ ...p, inputTokens, outputTokens }, reply.answer);
      message.set("独立文本已保存到当前对话，章节未改动");
      return;
    }
    const change =
      "call" in reply &&
      (reply.call.name === "save_draft" ||
        reply.call.name === "save_new_chapter_draft")
        ? reply.call
        : "answer" in reply && prior?.name === "write_prose"
          ? prior
          : undefined;
    if (change?.args.draftId) {
      const current = { ...p, inputTokens, outputTokens };
      const update = replacement(
        p.owner,
        context.cards(),
        p.id,
        p.steps,
        change,
        prior?.name === "write_prose"
          ? { ...current, model: current.writer }
          : current,
        "answer" in reply ? reply.answer : undefined,
        timeline.path(),
      );
      finish(current, update.next.output, { update });
      message.set("候选已换成新稿，标题和正式正文未改变");
      return;
    }
    const chapterCall =
      "call" in reply && reply.call.name === "save_new_chapter_draft"
        ? reply.call
        : "answer" in reply &&
            prior?.name === "write_prose" &&
            prior.args.volumeId
          ? prior
          : undefined;
    if (chapterCall) {
      const { newChapter, content } = newChapterCandidate(
        p.owner,
        context.cards(),
        p.steps,
        chapterCall,
        p.question,
        "answer" in reply ? reply.answer : undefined,
      );
      finish({ ...p, inputTokens, outputTokens }, content, { newChapter });
      message.set("新章候选已保存，尚未写入正式章节");
      return;
    }
    if (
      "call" in reply &&
      (reply.call.name === "remember_memory" ||
        reply.call.name === "forget_memory")
    ) {
      const call = reply.call;
      const observed = p.steps.flatMap((s) =>
        s.call.name === "read_memory" ? (JSON.parse(s.result).items ?? []) : [],
      );
      try {
        const change = memoryChange(
          session.data(),
          p.owner,
          call.args,
          call.name === "forget_memory",
          observed,
        );
        preview.set({
          ...p,
          inputTokens,
          outputTokens,
          memory: { call, change },
        });
        message.set("");
      } catch (cause) {
        preview.set(null);
        message.set(cause instanceof Error ? cause.message : "记忆未改变");
      }
      return;
    }
    if ("call" in reply && reply.call.name === "ask_author") {
      const prompt = authorPrompt(reply.call.args);
      preview.set({
        ...p,
        inputTokens,
        outputTokens,
        waiting: { call: reply.call, prompt },
      });
      message.set("");
      return;
    }
    if (
      "call" in reply &&
      reply.call.name === "save_draft" &&
      reply.call.args.kind === "skill"
    ) {
      const { kind, ...fields } = reply.call.args;
      const { proposal, body } = skillProposal(
        fields,
        p.owner.skills,
        p.steps,
        studyHash,
      );
      finish({ ...p, inputTokens, outputTokens }, body, { skill: proposal });
      message.set("已提交技能候选，采用后才会加入本书技能库");
      return;
    }
    const planning = "call" in reply && reply.call.name === "run_batch";
    if (planning && !p.steps.some((s) => readsDirectory(s.call))) throw Error();
    const goals = planning ? batchGoals(reply.call.args.steps) : undefined;
    if ("call" in reply && !planning && reply.call.name !== "save_draft") {
      const call = reply.call;
      if (call.name === "write_prose" && call.args.selection) {
        const locating = locate(p, call);
        if (locating.starts.length > 1) {
          preview.set({ ...p, inputTokens, outputTokens, locating });
          message.set("");
          return;
        }
      }
      const result = resultFor(p, call);
      if (p.steps.some((s) => s.call.name === call.name && s.result === result))
        throw Error();
      preview.set({
        ...p,
        steps: [...p.steps, { call, result }],
        inputTokens,
        outputTokens,
      });
      message.set(
        call.name === "write_prose"
          ? "确认后单独生成候选，原章不变"
          : "结果仅在本机展示，确认后才回传",
      );
      return;
    }
    const last = p.steps.at(-1);
    const draft =
      "call" in reply && !planning
        ? candidate(p.owner, p.revision, p.steps, reply.call, p.question)
        : "answer" in reply && last?.call.name === "write_prose"
          ? candidate(
              p.owner,
              p.revision,
              p.steps,
              last.call,
              p.question,
              reply.answer,
            )
          : undefined;
    const output =
      draft?.content ??
      ("answer" in reply
        ? reply.answer
        : goals!.map((line, i) => i + 1 + ". " + line).join("\n"));
    finish({ ...p, inputTokens, outputTokens }, output, {
      draft,
      goals,
      batchScope: planning
        ? (reply.call.args.scope as string | undefined)
        : undefined,
    });
    message.set(draft ? "已保存改稿候选，原文未改动" : "回答已加入本书对话");
  }
  function decideSkill(
    run: Run,
    fields?: { name: string; description: string; body: string },
  ) {
    const skill = run.turn?.skill;
    if (
      !ready() ||
      failed() ||
      busy() ||
      !skill ||
      skill.declined ||
      run.applied ||
      !b().runs.includes(run) ||
      run.turn?.removed ||
      run.turn?.thread !== threadId()
    )
      return "候选状态已变，请重新打开对话";
    if (!fields) {
      edit(() => {
        skill.declined = true;
      });
      return "";
    }
    try {
      const item = proposedSkill(
        fields.name.trim(),
        fields.description,
        fields.body,
      );
      const old = skill.replace
        ? b().skills.find((s) => s.name === skill.replace!.name)
        : undefined;
      if (
        skill.replace &&
        (!old || studyHash(skillStamp(old)) !== skill.replace.base)
      )
        return "原技能已变化，请重新读取后修改";
      if (
        [...b().skills, ...builtInSkills].some(
          (s) => s !== old && s.name === item.name,
        )
      )
        return "技能名称已使用，请换个名称";
      const files = skill.files ?? old?.files;
      if (files) item.files = files.map((f) => ({ ...f }));
      edit(() => {
        if (old) Object.assign(old, item);
        else b().skills.push(item);
        skill.name = item.name;
        skill.description = item.summary;
        run.output = item.body;
        run.applied = true;
      });
      return "";
    } catch {
      return "请核对名称（60 字以内，不含空格、斜线）、一句话说明和正文";
    }
  }
  return {
    acceptResearch(reanalyze?: boolean) {
      const p = preview();
      if (!p?.research || busy() || !verify(p)) return;
      try {
        if (!p.research.action && p.research.task.model !== studyModel())
          throw Error("拆书模型已变更，请重新核对");
        if (p.research.action === "resume")
          tasks.releaseTask(p.owner, p.id, p.research.task.id);
        const status = research.accept(p.research, reanalyze);
        finish(p, status);
        message.set("任务状态已记入本会话");
      } catch (error) {
        cancel();
        message.set(error instanceof Error ? error.message : "请重新核对任务");
      }
    },
    async acceptReparse() {
      const p = preview();
      if (!p?.reparse || busy() || !verify(p)) return;
      const { call, review } = p.reparse;
      reparsing = p;
      busy.set(true);
      try {
        const result = await attachments.apply(
          review,
          () => reparsing === p && preview() === p && valid(p),
          (from,to)=>{
            if((p.checked??p.revision)!==from)return;
            jobs.advanced(p.owner,from,to);
            p.checked=to;
          },
        );
        if (reparsing !== p || preview() !== p) return;
        const step = { call, result };
        const oldCatalog = p.steps.filter(
          ({ call: c }) =>
            c.name === "read_breakdown" &&
            c.args.attachmentId === review.id &&
            !c.args.chapterNo &&
            !c.args.chapterId,
        );
        const next = {
          ...p,
          reparse: undefined,
          steps: [...p.steps, step],
          receipts: [...(p.receipts ?? []), ...oldCatalog, step],
        };
        if (!valid(next)) throw Error("已更新目录，请重新核对章节内容");
        preview.set(next);
        message.set("已重新识别目录，确认后只回传目录结果");
      } catch (error) {
        if (reparsing !== p) return;
        cancel();
        message.set(error instanceof Error ? error.message : "未能更新目录");
      } finally {
        if (reparsing === p) {
          reparsing = undefined;
          busy.set(false);
        }
      }
    },
    async acceptScript() {
      const p = preview();
      if (
        !p?.script ||
        !runtime?.calculate ||
        !runtime.interrupt ||
        busy() ||
        !verify(p)
      )
        return;
      const { call, review } = p.script;
      const ticket = crypto.randomUUID();
      const unchanged = () =>
        scriptPreview(context.skills.active(), call.args).stamp ===
        review.stamp;
      scriptTicket = ticket;
      busy.set(true);
      try {
        if (!unchanged()) throw Error("技能已修改，请重新预览");
        const raw = await runtime.calculate(
          ticket,
          review.source,
          JSON.stringify([review.path, review.args]),
        );
        if (scriptTicket !== ticket || !verify(p)) return;
        if (!unchanged()) throw Error("技能已修改，已丢弃结果");
        const step = { call, result: scriptReceipt(review, raw) };
        preview.set({
          ...p,
          script: undefined,
          steps: [...p.steps, step],
          receipts: [...(p.receipts ?? []), step],
        });
        message.set("脚本结果仅在本机展示，确认后才回传");
      } catch (error) {
        if (scriptTicket !== ticket) return;
        cancel();
        message.set(
          "脚本未完成。仅支持独立 JavaScript 计算，请检查代码、参数和运行时间。",
        );
      } finally {
        if (scriptTicket === ticket) {
          scriptTicket = undefined;
          busy.set(false);
        }
      }
    },
    async acceptTaskControl() {
      const p = preview();
      if (!p?.taskControl || busy() || !verify(p)) return;
      const { view, action } = p.taskControl;
      busy.set(true);
      try {
        const now = tasks.prepare(p.owner, p.id, view.id, action);
        if (now.view.status !== view.status)
          throw Error("任务状态已变，请重新核对");
        const result = await tasks.control(p.owner, p.id, view.id, action);
        if (preview() !== p || !verify(p)) return;
        finish(
          p,
          "《" +
            result.title +
            "》" +
            result.scope +
            " · " +
            result.statusLabel +
            "\n任务编号 " +
            view.id,
        );
        message.set("任务状态已记入本会话");
      } catch (e) {
        if (preview() === p) {
          cancel();
          message.set(e instanceof Error ? e.message : "未完成任务操作");
        }
      } finally {
        busy.set(false);
      }
    },
    acceptCover() {
      const p = preview();
      if (!p?.cover || busy() || !verify(p)) return;
      try {
        const task = covers.prepare(p.owner, p.id, p.cover.brief);
        finish(
          p,
          "已开始生成《" +
            p.owner.name +
            "》的封面。\n" +
            task.brief.summary +
            "\n任务编号 " +
            task.id,
          { cover: task },
        );
        message.set("已发起封面任务，可在本会话查看结果");
        void covers.start(p.owner, task).catch(taskFailure);
      } catch (e) {
        message.set(e instanceof Error ? e.message : "请核对封面简报");
      }
    },
    confirmControl() {
      const p = preview();
      if (!p?.control || busy() || !verify(p)) return;
      const paused = p.control === "pause";
      const status = paused
        ? "已暂停，等待你继续。"
        : "本阶段已结束，已保存的内容和候选仍保留。";
      finish(
        {
          ...p,
          decisions: [...p.decisions, paused ? "作者确认暂停" : "作者确认结束"],
        },
        status,
        { paused },
      );
      tasks.hold(p.owner, p.id, p.control);
      message.set(paused ? "已暂停本轮写作" : "已结束本轮写作");
    },
    decideWriting(decision: WritingDecision, choice: string) {
      const p = preview();
      if (!p || p.preparation !== decision || busy() || !verify(p)) return;
      const { call } = decision;
      try {
        let result: string;
        if (decision.kind === "volume") {
          const volume = decision.volumes.find((v) => v.id === choice);
          if (!volume) return;
          result = JSON.stringify({
            ready: false,
            stage: "volume_selected",
            volumeId: choice,
            volume: volume.title,
            nextAction: "prepare_writing",
            message: "请沿用作者选择的卷，再核对前章。",
          });
        } else {
          if (choice !== "apply") return;
          if (decision.kind === "book") {
            if (jobs.items().length || context.file())
              return message.set("请先处理附件或其他等待中的对话");
            decision.apply();
            cancel();
            bookSaved?.();
            return;
          }
          const adopted = decision.apply();
          result = JSON.stringify({
            ready: call.name === "confirm_materials",
            adopted,
            ...(call.name === "prepare_writing"
              ? {
                  stage: "materials_saved",
                  draftSubmitted: false,
                  nextAction: "prepare_writing",
                }
              : {}),
            status:
              "已正式采用 " +
              adopted.length +
              " 份作品资料，请重新读取资料后继续。",
          });
        }
        const step = { call, result };
        // A prior list of IDs and statuses reflects the selection before adoption.
        // Never replay stale material bodies or stale writing preparations.
        const lists = p.steps.filter(
          (s) =>
            s.call.name === "read_book" &&
            ["drafts", "state"].includes(String(s.call.args.view)),
        );
        const next: Pending = {
          ...p,
          revision: repo.current(),
          checked: undefined,
          preparation: undefined,
          steps: [...p.steps, step],
          receipts: [...(p.receipts ?? []), step, ...lists],
        };
        if (!valid(next)) {
          cancel();
          message.set("已保存资料，本轮已结束，未回传旧内容");
          return;
        }
        preview.set(next);
        message.set(
          decision.kind === "volume"
            ? "已选分卷，确认后回传"
            : "已保存资料，确认后仅回传采用结果",
        );
      } catch (e) {
        cancel();
        message.set(e instanceof Error ? e.message : "未保存资料，请重新核对");
      }
    },
    acceptPlans() {
      const p = preview();
      if (!p?.plan || busy() || !verify(p)) return;
      const { volume, planned } = p.plan.review;
      const status =
        "已把 " + planned.length + " 章章纲写进目录，作者可在目录里改。";
      try {
        finish(
          p,
          [
            status,
            volume,
            ...planned.map(
              (row) =>
                "第" + row.chapterNo + "章 " + row.title + "\n" + row.summary,
            ),
          ].join("\n"),
          { plan: p.plan },
        );
        message.set(status);
      } catch (e) {
        cancel();
        message.set(e instanceof Error ? e.message : "章纲未写入");
      }
    },
    acceptRanking() {
      const p = preview();
      if (!p?.ranking || busy() || !verify(p)) return;
      const result = p.ranking.review.result();
      if (!result) return;
      preview.set({
        ...p,
        ranking: undefined,
        steps: [...p.steps, { call: p.ranking.call, result }],
      });
      message.set("结果仅在本机展示，确认后才回传");
    },
    platform,
    stopTask,
    canResume,
    pauseWork,
    resumeWork,
    hasPi: !!runtime,
    jobs,
    hold,
    resume,
    release,
    streaming,
    decideSkill,
    decideMemory,
    outgoing,
    prepare,
    respond,
    choosePassage,
    reselect,
    preview,
    cancel,
    confirm,
    revisions: createRevisions(
      session,
      threadId,
      context.cards,
      busy,
      timeline.path,
      (owner, thread, run) => {
        if (run.revision)
          message.set(
            run.applied
              ? "已采用改稿，原排版与正文保存在章节历史中"
              : "已放弃改稿，原章未改动",
          );
        void batch.applied(owner, thread, run).catch(taskFailure);
      },
    ),
  };
}
