import {
  chapterDraftLimit,
  revisionDocument,
  insertedPassage,
  type RevisionRange,
} from "../core/revisionFormat.ts";
import {
  passage,
  passagePositions,
  proseOutline,
  replacePassage,
} from "../core/proseBrief.ts";
import { describe } from "../core/character.ts";
import { activeFormat, sameJson, snapshot, write } from "../core/library.ts";
import { recycledChapters } from "../core/recycle.ts";
import {
  draftRef,
  pendingDraft,
  reviseDraft,
  type DraftRequest,
} from "../core/drafts.ts";
import type { Run } from "../core/writing";
import {
  executeBookTool,
  type ToolCall,
  type ToolStep,
} from "../core/bookTools.ts";
import type { Card } from "../core/cards";
import type { NewChapterProposal } from "../core/agentTurns";
import {
  adoptChapter,
  chapterEnd,
  chapterSource,
  checkNewChapter,
  matchingEnd,
} from "../core/newChapter.ts";
import type { Session } from "./session";
import { digest } from "../exchange/archive.ts";
import { markAdoption } from "../core/proseSamples.ts";
type Chapter = ReturnType<Session["c"]>;
type Book = ReturnType<Session["b"]>;
function sourceDoc(c: Chapter) {
  const format = activeFormat(c);
  return format?.doc ?? c.rich;
}
function consistent(c: Chapter) {
  const format = activeFormat(c);
  return (
    (!c.formatted || !!format) &&
    (!format || !c.rich || sameJson(format.doc, c.rich))
  );
}
function fingerprint(c: Chapter, range?: RevisionRange) {
  const doc = sourceDoc(c);
  // Retain the legacy key for plain full chapters, including batch targets.
  const fields = [
    c.volume,
    c.title,
    c.body,
    ...(doc || range ? [doc, range] : []),
  ];
  return digest(new TextEncoder().encode(JSON.stringify(fields)));
}
function source(
  owner: Book,
  revision: number,
  steps: ToolStep[],
  call: ToolCall,
) {
  const { chapterId, baseVersion } = call.args;
  const chapter = owner.chapters[Number(chapterId) - 1];
  const generated = call.name === "write_prose";
  const title =
    generated && call.args.title === undefined
      ? chapter?.title
      : call.args.title;
  if (
    (call.position && call.position.version !== revision) ||
    ((baseVersion !== undefined || !generated) && baseVersion !== revision) ||
    typeof chapterId !== "string" ||
    !steps.some(
      (s) =>
        s.call.args.chapterId === chapterId &&
        ((s.call.name === "read_chapter" &&
          s.call.args.purpose === "revision") ||
          (generated &&
            s.call.name === "prepare_writing" &&
            s.call.args.target === "chapter" &&
            JSON.parse(s.result).ready === true &&
            JSON.parse(s.result).chapter?.baseVersion === revision)),
    ) ||
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 120
  )
    throw Error("无有效改稿依据");
  if (
    !chapter ||
    chapter.body.length > chapterDraftLimit ||
    !consistent(chapter)
  )
    throw Error("请另行处理此章节");
  return { chapter, title };
}
// A selected-range candidate displays its whole chapter for comparison,
// but only its proposed replacement can be selected for another revision.
function editableDraft(owner: Book, r: Run) {
  const range = r.revision?.range;
  if (!range) return r.output;
  const text = insertedPassage(revisionSource(owner, r)!.body, r.output, range);
  if (!text) throw Error("候选选段已变化，请重新核对。");
  return text;
}
export function selectionReview(
  owner: Book,
  revision: number,
  steps: ToolStep[],
  call: ToolCall,
  question: string,
  thread: string,
  cards: Card[],
  path: Run[],
) {
  const prior = call.args.draftId
    ? requestedDraft(owner, cards, thread, steps, call, question, path)
    : undefined;
  const text = prior
    ? editableDraft(owner, prior)
    : source(owner, revision, steps, call).chapter.body;
  return {
    call,
    version: prior ? draftRef(owner, prior)!.revision : revision,
    ...passagePositions(text, call.args.selection),
  };
}
export function brief(
  owner: Book,
  revision: number,
  steps: ToolStep[],
  call: ToolCall,
  question: string,
  thread: string,
  cards: Card[],
  path: Run[],
) {
  const quotes = call.args.quotes ?? [];
  if (
    !Array.isArray(quotes) ||
    quotes.length > 6 ||
    quotes.some(
      (q) =>
        typeof q !== "string" ||
        !q.trim() ||
        q.length > 500 ||
        !question.includes(q),
    )
  )
    throw Error("作者原话无法核实");
  const a = call.args;
  const common = { 作者要求: question, 作者原话: quotes };
  if (a.standalone) {
    if (
      a.standalone === "text" &&
      (typeof a.original !== "string" || !question.includes(a.original))
    )
      throw Error("粘贴原文必须来自作者本次输入");
    return JSON.stringify({
      ...common,
      独立写作: a.standalone === "text" ? "修改粘贴原文" : "短篇",
      标题: a.title,
      原文: a.original,
      计划: a.plan,
      事实: a.facts,
    });
  }
  if (call.args.draftId) {
    const r = requestedDraft(owner, cards, thread, steps, call, question, path);
    if (a.selection)
      return JSON.stringify({
        ...common,
        候选标题: r.revision?.title ?? r.turn!.newChapter!.title,
        ...draftRef(owner, r),
        选段改写: passage(
          editableDraft(owner, r),
          a.selection,
          call.position?.occurrence,
        ),
      });
    const range = r.revision?.range;
    const selected = range
      ? insertedPassage(revisionSource(owner, r)!.body, r.output, range)
      : undefined;
    if (range && !selected) throw Error("候选选段已变化，请重新核对。");
    return JSON.stringify({
      作者要求: question,
      作者原话: quotes,
      修改范围: range
        ? "只改候选指定选段，返回完整候选正文，选段前后原样保留。"
        : "只修改未采用候选，标题与正式章节不变。",
      候选选段: range ? { 起点: range.start, 内容: selected } : undefined,
      候选标题: r.revision?.title ?? r.turn!.newChapter!.title,
      ...draftRef(owner, r),
      原文: r.output,
    });
  }
  const sourceNotes: Record<string, unknown> = {};
  if (a.facts) sourceNotes.情节事实 = a.facts;
  if (
    (a.terms as string[] | undefined)?.length ||
    (a.chapterNos as number[] | undefined)?.length
  ) {
    const result = executeBookTool(owner, cards, {
      id: "evidence",
      name: "search_chapters",
      args: {
        terms: a.terms,
        chapterNos: a.chapterNos,
        volumeId: a.volumeId,
        chapterId: a.chapterId,
      },
    });
    sourceNotes.前文出处 = JSON.parse(result).出处;
  }
  if (Array.isArray(a.outlineIds) && a.outlineIds.length) {
    const nodes = steps
      .filter(
        ({ call }) =>
          call.name === "read_references" ||
          (call.name === "read_book" && call.args.view === "references"),
      )
      .flatMap((s) => JSON.parse(s.result).outlineNodes ?? []);
    sourceNotes.大纲 = a.outlineIds.map((id) => {
      const node = nodes.find(
        (n) => String(n.id) === String(id) && n.nodeType === 1,
      );
      if (!node) throw Error("请先读取要引用的大纲正文节点");
      return node;
    });
  }
  if (call.args.volumeId !== undefined) {
    const { preparation } = preparedEnd(owner, steps, call);
    return JSON.stringify({
      作者要求: question,
      作者原话: quotes,
      新章标题: call.args.title,
      ...sourceNotes,
      本章目标和停笔处: preparation.本章规划?.summary
        ? undefined
        : call.args.plan,
      新章准备: preparation,
    });
  }
  const { chapter } = source(owner, revision, steps, call);
  return JSON.stringify({
    作者要求: question,
    作者原话: quotes,
    卷: chapter.volume,
    章题: chapter.title,
    ...sourceNotes,
    本章规划: chapter.prosePlan?.summary
      ? chapter.prosePlan
      : (a.plan ?? chapter.prosePlan),
    ...(a.selection
      ? {
          选段改写: passage(
            chapter.body,
            a.selection,
            call.position?.occurrence,
          ),
        }
      : { 原文: chapter.body }),
  });
}
export function candidate(
  owner: Book,
  revision: number,
  steps: ToolStep[],
  call: ToolCall,
  question: string,
  answer?: string,
) {
  const { chapter, title } = source(owner, revision, steps, call);
  const content =
    call.name === "write_prose"
      ? call.args.selection
        ? replacePassage(
            chapter.body,
            call.args.selection,
            answer,
            call.position?.occurrence,
          )
        : answer
      : call.args.content;
  if (
    typeof content !== "string" ||
    !content.trim() ||
    content.length > chapterDraftLimit ||
    chapter.body === content ||
    (call.name !== "write_prose" &&
      (call.name !== "save_draft" || !question.includes(content)))
  )
    throw Error("候选不符合作者要求");
  let range: RevisionRange | undefined;
  if (call.name === "write_prose" && call.args.selection) {
    const { start, end } = passage(
      chapter.body,
      call.args.selection,
      call.position?.occurrence,
    );
    range = { start, end };
    if (
      revisionDocument(chapter.body, sourceDoc(chapter), content, range) ===
      null
    )
      throw Error("章节排版无法定位选段，原文未改动。");
  }
  const taken = new Set([
    ...owner.chapters.map((c) => c.agentKey),
    ...recycledChapters(owner).map((c) => c.agentKey),
    ...owner.runs.map((r) => r.revision?.key),
  ]);
  let key = chapter.agentKey;
  if (!key) {
    key = 1;
    while (taken.has(key)) key++;
  }
  return {
    chapter,
    content,
    plan: !chapter.prosePlan?.summary.trim()
      ? proseOutline(call.args.plan)
      : undefined,
    revision: {
      key,
      base: fingerprint(chapter, range),
      ...(range ? { range } : {}),
      title,
      verbatim: call.name === "save_draft",
    },
  };
}
// bookAgent verifies each tool result again before sending and on return.
// A new chapter may only consume the approved preparation of this turn.
function preparedEnd(owner: Book, steps: ToolStep[], call: ToolCall) {
  const step = steps.findLast((s) => s.call.name === "prepare_writing");
  if (
    !step ||
    steps.some(
      (s) =>
        s.call.name === "read_chapter" && s.call.args.purpose === "revision",
    )
  )
    throw Error("请先核对新章位置");
  const preparation = JSON.parse(step.result);
  const end = chapterEnd(owner, undefined, step.call.args.volumeId);
  if (
    !end.ready ||
    preparation.ready !== true ||
    end.volumeId !== preparation.volumeId ||
    end.volume !== preparation.volume ||
    end.placement !== preparation.placement ||
    (call.args.volumeId !== undefined && call.args.volumeId !== end.volumeId)
  )
    throw Error("写作位置已变化");
  return { end, preparation };
}
const hash = (text: string) => digest(new TextEncoder().encode(text));
function references(owner: Book, cards: Card[], run?: Run) {
  if (run?.turn?.newChapter && !run.turn.newChapter.referenceVersion) {
    // v1 used the latest twelve approved cards, before stable material IDs.
    const clip = (text: string, n: number) =>
      text.length <= n
        ? text
        : text.slice(0, n).replace(/[\uD800-\uDBFF]$/, "") + "…";
    const active = cards.filter(
      (c) => owner.cards.includes(c) && !c.removed && c.kind !== "提示词",
    );
    const previous = JSON.stringify({
      可用数: active.length,
      资料: active.slice(-12).map((c) => ({
        类别: c.kind,
        标题: clip(c.title, 80),
        内容: clip(
          [c.content, describe(c.character)].filter(Boolean).join("\n"),
          420,
        ),
      })),
    });
    if (matchingEnd(owner, run, hash, previous)) return previous;
  }
  return executeBookTool(owner, cards, {
    name: "read_references",
    id: "materials",
    args: {},
  });
}

export function newChapterCandidate(
  owner: Book,
  cards: Card[],
  steps: ToolStep[],
  call: ToolCall,
  question: string,
  answer?: string,
) {
  const { end } = preparedEnd(owner, steps, call);
  const verbatim = call.name === "save_new_chapter_draft";
  if (
    !verbatim &&
    (call.name !== "write_prose" ||
      !call.args.volumeId ||
      steps.at(-1)?.call !== call)
  )
    throw Error("新章请求无效");
  const { title, content } = checkNewChapter(
    call.args.title,
    verbatim ? call.args.content : answer,
  );
  if (verbatim && !question.includes(content))
    throw Error("新章定稿必须逐字来自作者");
  const newChapter: NewChapterProposal = {
    title,
    verbatim,
    volume: end.volume,
    volumeId: end.volumeId,
    placement: end.placement,
    continuity: "directory",
    referenceVersion: 2,
    plan: proseOutline(call.args.plan),
    base: hash(chapterSource(owner, end, references(owner, cards))),
  };
  return { newChapter, content };
}

function revisionSource(owner: Book, run: Run) {
  if (!run.revision) return;
  const rows = owner.chapters.filter((c) => c.agentKey === run.revision!.key);
  if (rows.length !== 1) return;
  const c = rows[0];
  if (consistent(c) && run.revision.base === fingerprint(c, run.revision.range))
    return c;
}

function requestedDraft(
  owner: Book,
  cards: Card[],
  thread: string,
  steps: ToolStep[],
  call: ToolCall,
  question: string,
  path: Run[],
) {
  const { draftId, revision } = call.args;
  const r = pendingDraft(owner, thread, draftId, revision);
  if (
    !r ||
    !path.includes(r) ||
    typeof draftId !== "string" ||
    steps.some(
      (s) =>
        s.call.name === "prepare_writing" ||
        (s.call.name === "read_chapter" && s.call.args.purpose === "revision"),
    )
  )
    throw Error("请核对本次要修改的候选。");
  const current = draftRef(owner, r)!;
  if (call.position && call.position.version !== current.revision)
    throw Error("候选已变化，请重新选择。");
  const seen = steps.some(
    (s) =>
      s.call.name === "read_book" &&
      (s.call.args.view === "drafts" || s.call.args.view === "state") &&
      JSON.parse(s.result).drafts.some(
        (d: typeof current) =>
          d.draftId === draftId && d.revision === current.revision,
      ),
  );
  if (!seen && !question.includes(draftId))
    throw Error("请先读取待修改的候选编号。");
  if (
    r.revision
      ? !revisionSource(owner, r)
      : !matchingEnd(owner, r, hash, references(owner, cards, r))
  )
    throw Error("候选原章、位置或前文已变化，请重新核对。");
  return r;
}

export function replacement(
  owner: Book,
  cards: Card[],
  thread: string,
  steps: ToolStep[],
  call: ToolCall,
  request: Omit<DraftRequest, "verbatim">,
  answer: string | undefined,
  path: Run[],
) {
  const verbatim =
    call.name === "save_draft" || call.name === "save_new_chapter_draft";
  if (!verbatim && (call.name !== "write_prose" || steps.at(-1)?.call !== call))
    throw Error("候选请求无效。");
  const prior = requestedDraft(
    owner,
    cards,
    thread,
    steps,
    call,
    request.question,
    path,
  );
  let content = verbatim ? call.args.content : answer;
  if (!verbatim && call.args.selection) {
    const revised = replacePassage(
      editableDraft(owner, prior),
      call.args.selection,
      answer,
      call.position?.occurrence,
    );
    const range = prior.revision?.range;
    if (range) {
      const body = revisionSource(owner, prior)!.body;
      content = body.slice(0, range.start) + revised + body.slice(range.end);
    } else content = revised;
  }
  if (prior.revision && content === revisionSource(owner, prior)?.body)
    throw Error("候选与正式正文相同。");
  const next = reviseDraft(owner, thread, prior, content, {
    verbatim,
    model: request.model,
    question: request.question,
    decisions: request.decisions,
    inputTokens: request.inputTokens,
    outputTokens: request.outputTokens,
  });
  if (
    next.revision?.range &&
    !insertedPassage(
      revisionSource(owner, prior)!.body,
      next.output,
      next.revision.range,
    )
  )
    throw Error("请只修改选段内的正文。");
  return { prior, next };
}

export function replaceRun(owner: Book, prior: Run, next: Run) {
  const index = owner.runs.indexOf(prior);
  if (index < 0) throw Error("候选已变化。");
  // Moving an older candidate ahead of its descendants would break Pi links.
  owner.runs.splice(index, 1, next);
}

export function createRevisions(
  session: Session,
  thread: () => string,
  cards: () => Card[],
  busy: () => boolean,
  path: () => Run[],
  decided?: (owner: Book, thread: string, run: Run) => void,
) {
  const { b, edit, ready, failed } = session;
  function target(r: Run) {
    if (
      !r.revision ||
      r.applied ||
      r.revision.declined ||
      !r.turn ||
      r.turn.removed ||
      r.turn.thread !== thread() ||
      !path().includes(r)
    )
      return;
    return b().chapters.find((c) => c.agentKey === r.revision!.key);
  }
  function matches(r: Run) {
    const draft = target(r);
    return (
      !!draft && !session.access.actionLocked(draft) && !!revisionSource(b(), r)
    );
  }
  function projection(r: Run) {
    const c = target(r);
    return c && r.revision
      ? revisionDocument(c.body, sourceDoc(c), r.output, r.revision.range)
      : null;
  }
  function decide(r: Run, accept: boolean) {
    if (
      !ready() ||
      failed() ||
      busy() ||
      !r.revision ||
      !r.turn ||
      r.turn.removed ||
      r.turn.thread !== thread() ||
      !path().includes(r) ||
      r.applied ||
      r.revision.declined
    )
      return;
    if (!accept) {
      edit(() => {
        r.revision!.declined = true;
      });
      decided?.(b(), thread(), r);
      return;
    }
    const c = target(r);
    if (!c || !matches(r)) return;
    const doc = projection(r);
    if (doc === null) return;
    edit(() => {
      if (!activeFormat(c) && c.rich)
        c.formatted = { body: c.body, doc: c.rich };
      snapshot(c, "Agent采用前快照");
      write(
        c,
        r.output,
        new Date(),
        !r.revision!.verbatim && !r.turn?.draftEdit?.manual,
        undefined,
        undefined,
        doc,
      );
      r.applied = true;
      markAdoption(b(), c, r, hash);
    });
    decided?.(b(), thread(), r);
  }
  function pendingChapter(r: Run) {
    return (
      ready() &&
      !failed() &&
      !busy() &&
      !!r.turn?.newChapter &&
      !r.turn.removed &&
      r.turn.thread === thread() &&
      !r.applied &&
      !r.turn.newChapter.declined &&
      path().includes(r)
    );
  }
  function destination(r: Run) {
    if (!pendingChapter(r) || session.access.structureLocked()) return;
    return matchingEnd(b(), r, hash, references(b(), cards(), r));
  }
  function decideChapter(r: Run, accept: boolean) {
    if (!pendingChapter(r)) return;
    if (!accept) {
      edit(() => {
        r.turn!.newChapter!.declined = true;
      });
      decided?.(b(), thread(), r);
      return;
    }
    if (!destination(r)) return;
    edit(() => {
      if (adoptChapter(b(), r, hash, references(b(), cards(), r)))
        markAdoption(b(), b().chapters[b().index], r, hash);
    });
    if (r.applied) decided?.(b(), thread(), r);
  }
  function editBody(r: Run, revision: number, text: string) {
    const ref = draftRef(b(), r);
    if (
      !ready() ||
      failed() ||
      busy() ||
      !ref ||
      ref.revision !== revision ||
      (r.revision ? !matches(r) : !destination(r))
    )
      return "候选或原章已变化，请重新核对。";
    if (r.revision && target(r)?.body === text) return "候选与正式正文相同。";
    try {
      if (
        r.revision?.range &&
        !insertedPassage(target(r)!.body, text, r.revision.range)
      )
        return "请只修改选段内的正文，保留前后文。";
      const next = reviseDraft(b(), thread(), r, text);
      edit(() => replaceRun(b(), r, next));
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "修改失败，请重新核对。";
    }
  }
  return {
    target,
    matches,
    projection,
    decide,
    destination,
    decideChapter,
    editBody,
  };
}
