import { sameJson, snapshot, write, type Library } from "../core/library";
import { resolvePrompt } from "../core/prompts/resolve";
import { storyFactSettings } from "../core/storyFacts";
import {
  isolatedWorkflowSnapshot,
  workflowStoryLink,
} from "../core/workflowStory";
import { blank, unchanged } from "../core/queue";
import { DeclinedRequest } from "../core/providers";
import {
  appendChapterBatch,
  beatsRequest,
  chapterPrompt,
  chapterTargetWords,
  chapterTemperature,
  countRemainingChapters,
  parseChapterBatch,
  parseChapterBeats,
  planningRequest,
  resolveVolumeWork,
} from "../core/workflowPlanning";
import {
  needsRevision,
  readWorkflowAdjustment,
  readWorkflowCheck,
  validRevision,
  workflowCheck,
  workflowCheckContext,
  workflowPlotAdjustment,
  workflowQuality,
  workflowRevision,
  type DraftIssue,
} from "../core/workflowQuality";
import {
  ledgerIndex,
  ledgerPrompt,
  readLedgerResult,
} from "../core/storyLedger";
import {
  stage,
  updateProgress,
  updateWords,
  type WorkflowTask,
} from "../core/workflowTask";
import { digest } from "../exchange/archive";
import type { Session } from "./session";
import type { Services } from "./ports";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
const hash = (s: string) => digest(new TextEncoder().encode(s));
export const resumableStep = (c: Chapter) =>
  !!c.prosePlan && unchanged(c) && !c.step?.key && !c.step?.goal;
const pending = (c: Chapter) =>
  !!c.prosePlan &&
  c.workflowIncomplete !== false &&
  (c.workflowIncomplete === true || (!c.step && blank(c)) || resumableStep(c));
export const remainingChapters = (book: Book) =>
  countRemainingChapters(book, undefined, pending);
export const currentChapter = (book: Book, t: WorkflowTask) =>
  book.chapters.find((c) => c.workflowId === t.currentChapterId);
// Reserve only the known destination while the queued snapshot reaches disk.
// No chapter IDs or partial flags are written until next() actually starts.
export function queuedChapter(book: Book, t: WorkflowTask) {
  if (t.single || t.review || t.rewrite || t.checkpoint)
    return currentChapter(book, t);
  try {
    return resolveVolumeWork(book, undefined, pending)?.pendingInVolume[0];
  } catch {
    // next() reports a malformed or changed plan through the normal stop path.
    return undefined;
  }
}
export const chapterStamp = (c: Chapter) =>
  hash(
    JSON.stringify([
      c.workflowId,
      c.volume,
      c.title,
      c.body,
      c.edited,
      c.formatted,
      c.rich,
      c.step,
      c.prosePlan,
    ]),
  );
export function restoreOriginal(c: Chapter, t: WorkflowTask) {
  const original = t.preRewrite;
  if (!original || original.version !== chapterStamp(c)) return false;
  if (
    original.body !== c.body ||
    original.title !== c.title ||
    !sameJson(c.prosePlan, original.plan)
  ) {
    snapshot(c);
    c.body = original.body;
    c.edited = Date.now();
    c.listen = 0;
  }
  c.title = t.currentChapterTitle = original.title;
  if (original.plan) c.prosePlan = original.plan;
  else delete c.prosePlan;
  delete c.workflowIncomplete;
  delete t.preRewrite;
  return true;
}

export function targetChapter(b: Book, c: Chapter, t: WorkflowTask) {
  c.workflowId ??= crypto.randomUUID();
  if (t.currentChapterId !== c.workflowId) {
    t.generatedWords = 0;
    delete t.checkpoint;
    delete t.rewrite;
  }
  t.currentChapterId = c.workflowId;
  t.currentChapterTitle = c.title;
  t.chapterNo = b.chapters.indexOf(c) + 1;
}
export function finishChapter(b: Book, c: Chapter, t: WorkflowTask) {
  c.workflowIncomplete = false;
  delete t.checkpoint;
  delete t.rewrite;
  delete t.review;
  delete t.plot;
  delete t.preRewrite;
  t.finishedChapters++;
  updateProgress(t, t.single ? 0 : remainingChapters(b));
  stage(
    t,
    "第" +
      t.chapterNo +
      "章《" +
      c.title +
      "》完成（" +
      t.generatedWords +
      " 字）",
  );
}

type Stop = "paused" | "interrupted" | "canceled" | "failed";
const changed = "章节内容或目录已变化，已保留本地修改，请核对后继续";
const blocked = "请先处理手动队列、排版或富文本内容";
const checkpointError = "断点未保存，请检查设备空间后重试";
export function createWorkflowWriter(
  session: Session,
  services: Services,
  owner: Book,
  t: WorkflowTask,
  model: () => string,
  onPreview: (text: string) => void,
  release: () => void,
  backgroundModel?: () => string,
  criticModel?: () => string,
) {
  const { data, edit, ready, repo } = session;
  const abort = new AbortController();
  const signal = abort.signal;
  const edits = () => data().promptEdits;
  // The writer is bound to an object in this open library, never an index
  // or a title which might refer to another book after a switch or restore.
  const attached = () =>
    ready() && owner.workflow === t && data().books.includes(owner);
  let active = true;
  let target: Chapter | undefined;
  let version = "";
  let checkedAt = -1;
  let prefix: {
    chapter: Chapter;
    title: string;
    volume: string;
    body: string;
    edited?: number;
  }[] = [];
  let latest = "",
    complete = false;
  function chapterVersion(c: Chapter) {
    return JSON.stringify([
      c.workflowId,
      c.volume,
      c.title,
      c.body,
      c.edited,
      c.formatted,
      c.rich,
      c.step,
      c.prosePlan,
      owner.chapters.indexOf(c),
    ]);
  }
  function unchangedTarget() {
    if (!target) return true;
    if (owner.chapters[prefix.length] !== target) return false;
    if (checkedAt === repo.current()) return true;
    if (
      version !== chapterVersion(target) ||
      prefix.some(
        ({ chapter, title, volume, body, edited }, i) =>
          chapter !== owner.chapters[i] ||
          chapter.title !== title ||
          chapter.volume !== volume ||
          chapter.body !== body ||
          chapter.edited !== edited,
      )
    )
      return false;
    checkedAt = repo.current();
    return true;
  }
  function check() {
    if (!active || signal.aborted || !attached() || !unchangedTarget())
      throw Error(changed);
    if (session.failed()) throw Error(checkpointError);
  }
  function saveText(c: Chapter, text: string) {
    if (c.body !== text) {
      snapshot(c);
      write(c, text, new Date(), true);
    }
    updateWords(t, text);
  }
  function end() {
    active = false;
    release();
    abort.abort();
  }
  function stop(status: Stop, reason = "") {
    if (!active) return;
    const safe = unchangedTarget();
    end();
    if (!attached()) return;
    edit(() => {
      if (!t.single && target && safe && latest.trim()) {
        saveText(target, latest);
        t.checkpoint = { source: target.body, text: latest, complete };
      }
      if (!safe) {
        delete t.checkpoint;
        delete t.rewrite;
        if (status !== "canceled") {
          status = "failed";
          reason = changed;
        }
      }
      if (t.review && status !== "canceled") {
        stage(t, "请重新确认本章", "review_required");
        t.errorMessage = reason;
        return;
      }
      if (t.single && !t.review) {
        const c = currentChapter(owner, t);
        if (c && safe && c.workflowIncomplete) restoreOriginal(c, t);
        delete t.checkpoint;
        if (status === "interrupted" || status === "paused")
          status = "canceled";
      }
      if (status === "canceled") {
        const c = currentChapter(owner, t);
        if (c && t.review) c.workflowIncomplete = false;
        delete t.review;
        delete t.plot;
        delete t.rewrite;
        delete t.checkpoint;
        if (t.single) {
          delete t.preRewrite;
          if (target) delete target.workflowIncomplete;
        }
        try {
          t.remainingChapters = remainingChapters(owner);
        } catch {
          /* Keep the last valid count if the directory is being repaired. */
        }
      }
      t.errorMessage = reason;
      stage(
        t,
        {
          paused: "已暂停",
          interrupted: "生成中断，可从断点继续",
          failed: "生成失败",
          canceled: "已停止",
        }[status],
        status,
      );
    });
  }
  async function durable() {
    const result = await repo.drain();
    check();
    if (result.primary !== "saved" || result.copy === "failed")
      throw Error(checkpointError);
  }
  async function request(
    scene: string,
    input: string,
    temperature?: number,
    code = t.model,
  ) {
    await durable();
    const r = await services.runLocal(code, input, "自定义", {
      signal,
      recordBook: owner,
      workflowScene: scene,
      ...(temperature === undefined ? {} : { temperature }),
    });
    check();
    return r.output;
  }
  function log(s: string) {
    check();
    edit(() => stage(t, s));
  }
  function select(c: Chapter) {
    target = c;
    checkedAt = -1;
    prefix = owner.chapters
      .slice(0, owner.chapters.indexOf(c))
      .map((chapter) => ({
        chapter,
        title: chapter.title,
        volume: chapter.volume,
        body: chapter.body,
        edited: chapter.edited,
      }));
    version = chapterVersion(c);
    latest = "";
    complete = false;
    onPreview("");
  }
  async function adjust(feedback: string) {
    const c = currentChapter(owner, t);
    if (!c || !t.review) throw Error(changed);
    select(c);
    log("正在调整第" + t.chapterNo + "章剧情");
    const result = await request(
      "建书·剧情调整",
      workflowPlotAdjustment(
        c.title,
        c.body,
        feedback,
        edits(),
        t.single
          ? { chapterNo: t.chapterNo, summary: c.prosePlan?.summary ?? "" }
          : undefined,
      ),
    );
    check();
    const plot = readWorkflowAdjustment(result);
    end();
    edit(() => {
      t.plot = { ...plot, version: chapterStamp(c), instruction: feedback };
      stage(t, "请确认新章纲", "review_required");
    });
  }
  async function guard(c: Chapter, source: Book) {
    const cards = owner.cards.filter((card) =>
      session.provenance.allowed(owner, card),
    );
    const ctx = workflowCheckContext(
      isolatedWorkflowSnapshot(source, hash, c),
      c,
      hash,
      cards,
      latest,
    );
    const input = workflowCheck(latest, ctx, edits());
    let issues: DraftIssue[] = [];
    if (!input) return issues;
    try {
      log("正在核对第" + t.chapterNo + "章与设定是否一致");
      const raw = await request(
        "建书·正文核对",
        input,
        resolvePrompt(edits(), "draft-guard", "reviewSystem").temperature,
        criticModel?.() || t.model,
      );
      check();
      issues = readWorkflowCheck(raw, latest);
      if (needsRevision(issues)) {
        log("发现设定冲突，正在修订第" + t.chapterNo + "章");
        const revised = await request(
          "建书·正文修订",
          workflowRevision(latest, issues, ctx, edits()),
          resolvePrompt(edits(), "draft-guard", "reviseSystem").temperature,
        );
        check();
        if (validRevision(latest, revised)) {
          latest = revised;
          onPreview(latest);
          return [];
        }
      }
    } catch (e) {
      check();
      if (e instanceof DeclinedRequest) throw e;
      log("本次核对或修订未完成，保留原稿");
    }
    return issues;
  }
  async function indexChapter(c: Chapter) {
    if (c.body.length > 40000 || !c.body.trim()) return;
    const find = () =>
      ledgerIndex(owner, hash).find((row) => row.chapter === c);
    const row = find();
    if (!row || row.current || row.proposed) return;
    try {
      log("正在整理第" + row.no + "章故事状态");
      const code = backgroundModel?.() || t.model;
      const settings = storyFactSettings(edits());
      const proposal = await request(
        "建书·故事状态",
        ledgerPrompt(row, settings),
        settings.temperature ?? 0.2,
        code,
      );
      check();
      const current = find();
      if (
        !current ||
        current.stamp !== row.stamp ||
        current.current ||
        current.proposed
      )
        return;
      const text = readLedgerResult(proposal, c.body, settings);
      edit(() => {
        c.proposedPage = {
          stamp: row.stamp,
          text,
          editedAt: Date.now(),
          model: code,
        };
        const link = workflowStoryLink(owner, c, hash);
        if (link) (t.storyLinks ??= []).push(link);
      });
    } catch (e) {
      check();
      if (e instanceof DeclinedRequest) throw e;
      log("故事状态未整理，可稍后在故事状态中补记");
    }
  }
  async function compose(c: Chapter, source: Book) {
    const saved = t.checkpoint;
    const matching = saved && saved.source === c.body;
    const base = matching ? saved.text : t.rewrite ? "" : c.body;
    latest = base;
    complete = !!matching && saved.complete;
    let shown = -Infinity,
      stored = -Infinity;
    function emit(s: string, final = false) {
      check();
      latest = base ? base + "\n" + s : s;
      const now = Date.now();
      if (!final && now - shown < 300) return;
      shown = now;
      onPreview(latest);
      if (!final && now - stored < 2000) return;
      stored = now;
      complete = final;
      edit(() => {
        t.updatedAt = now;
        updateWords(t, latest);
        if (t.single)
          t.progress = Math.min(
            95,
            Math.round((100 * t.generatedWords) / chapterTargetWords(source)),
          );
        t.checkpoint = { source: c.body, text: latest, complete };
      });
    }
    if (!complete) {
      const promptEdits = edits();
      const temperature = chapterTemperature(promptEdits);
      const input = chapterPrompt(
        isolatedWorkflowSnapshot(source, hash, c),
        c,
        {
          partialText: base,
          instruction: t.rewrite?.instruction,
          baseText: t.rewrite?.baseText.slice(0, 4000),
          promptEdits,
          hash,
        },
      );
      log("开始写第" + t.chapterNo + "章《" + c.title + "》");
      await durable();
      const result = await services.streamLocal(
        t.model,
        input,
        (s) => emit(s),
        signal,
        {
          recordBook: owner,
          workflowScene: "建书·正文",
          temperature,
        },
      );
      check();
      if (!result.output.trim()) throw Error("生成结果为空，请重试");
      emit(result.output, true);
    }
    const issues = t.single ? [] : await guard(c, source);
    check();
    const {
      summary,
      issues: notes,
      requiresAction,
    } = workflowQuality(
      latest,
      chapterTargetWords(source),
      data().preferences,
      issues,
    );
    edit(() => {
      saveText(c, latest);
      delete t.checkpoint;
      delete t.rewrite;
      if (requiresAction || t.single) {
        if (t.single) t.progress = 100;
        if (t.preRewrite) t.preRewrite.version = chapterStamp(c);
        t.review = { summary, issues: notes };
        delete t.suggestions;
        stage(t, "请确认第" + t.chapterNo + "章", "review_required");
      } else {
        if (notes.length) t.suggestions = { summary, issues: notes };
        else delete t.suggestions;
        finishChapter(owner, c, t);
      }
    });
    latest = "";
    target = undefined;
    if (requiresAction || t.single) end();
    else await indexChapter(c);
  }
  async function next() {
    check();
    const single = t.single ? currentChapter(owner, t) : undefined;
    if (t.single && !single) throw Error(changed);
    const work = t.single ? null : resolveVolumeWork(owner, undefined, pending);
    if (t.single ? t.finishedChapters > 0 : !work) {
      end();
      edit(() => {
        t.progress = 100;
        t.remainingChapters = t.single ? remainingChapters(owner) : 0;
        stage(t, t.single ? "本章重写完成" : "自动生文已完成", "succeeded");
      });
      return;
    }
    const code = model();
    if (!code) throw Error("请先选择可用的正文模型");
    // Editing the book or rules panel affects the next chapter. Keep this
    // chapter's parameters stable through beat expansion, writing and review.
    const runtime = {
      profile: owner.profile && { ...owner.profile },
      prosePlan: owner.prosePlan && { ...owner.prosePlan },
    };
    const source = { ...owner, ...runtime };
    const c = single ?? work?.pendingInVolume[0];
    if (!c && work) {
      const plan = planningRequest(source, work, edits());
      edit(() => {
        t.model = code;
        stage(t, "正在规划《" + work.volume.title + "》接下来的章纲");
      });
      const raw = await request("建书·章纲规划", plan.input);
      check();
      const refreshed = resolveVolumeWork(owner, undefined, pending);
      if (
        !refreshed ||
        refreshed.pendingInVolume.length ||
        planningRequest({ ...owner, ...runtime }, refreshed, edits()).input !==
          plan.input
      )
        throw Error(changed);
      const items = parseChapterBatch(raw, plan.count);
      edit(() => {
        const created = appendChapterBatch(owner, plan, items, Date.now());
        if (!created.length) throw Error(changed);
        stage(t, "已规划 " + created.length + " 章章纲");
      });
      return;
    }
    if (!c) throw Error(changed);
    if (c.step || c.formatted || c.rich) throw Error(blocked);
    if (
      t.rewrite &&
      (c.workflowId !== t.currentChapterId ||
        c.body !== (t.checkpoint?.source ?? t.rewrite.baseText))
    )
      throw Error(changed);
    edit(() => {
      t.model = code;
      targetChapter(owner, c, t);
      c.workflowIncomplete = true;
      updateProgress(t, work?.remaining ?? 1);
      stage(t, "正在准备第" + t.chapterNo + "章《" + c.title + "》");
    });
    select(c);
    const beats = beatsRequest(source, c, work?.volume, edits());
    if (beats) {
      const raw = await request("建书·章节细纲", beats.input);
      check();
      const detail = parseChapterBeats(raw);
      edit(() => {
        c.prosePlan!.detail = detail;
        c.prosePlan!.expanded = true;
        if (t.preRewrite) t.preRewrite.version = chapterStamp(c);
      });
      version = chapterVersion(c);
    }
    await compose(c, source);
  }
  async function run(plot?: string, accepted?: Chapter) {
    try {
      const initial = currentChapter(owner, t);
      if (initial && (plot !== undefined || t.rewrite || t.checkpoint))
        select(initial);
      await durable();
      target = undefined;
      if (plot !== undefined) return await adjust(plot);
      if (accepted) await indexChapter(accepted);
      while (active) {
        await next();
        if (active) await durable();
      }
    } catch (e) {
      if (!active) return;
      stop(
        e instanceof DeclinedRequest ? "paused" : "failed",
        e instanceof Error ? e.message : "生成失败，请核对模型",
      );
    }
  }
  return { run, stop, attached };
}
