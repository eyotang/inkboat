import { activeFormat, snapshot, write } from "../core/library";
import type { Run } from "../core/writing";
import type { ToolCall, ToolStep } from "../core/bookTools";
import type { Session } from "./session";
import { digest } from "../exchange/archive";
type Chapter = ReturnType<Session["c"]>;
type Book = ReturnType<Session["b"]>;
const fingerprint = (c: Chapter) =>
  digest(new TextEncoder().encode(JSON.stringify([c.volume, c.title, c.body])));
function source(
  owner: Book,
  revision: number,
  steps: ToolStep[],
  call: ToolCall,
) {
  const { chapterId, baseVersion, title } = call.args;
  if (
    baseVersion !== revision ||
    typeof chapterId !== "string" ||
    !steps.some(
      (s) =>
        s.call.name === "read_chapter" &&
        s.call.args.chapterId === chapterId &&
        s.call.args.purpose === "revision",
    ) ||
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 120
  )
    throw Error("无有效改稿依据");
  const chapter = owner.chapters[Number(chapterId) - 1];
  if (
    !chapter ||
    chapter.body.length > 6000 ||
    activeFormat(chapter) ||
    chapter.rich
  )
    throw Error("请另行处理此章节");
  return { chapter, title };
}
export function brief(
  owner: Book,
  revision: number,
  steps: ToolStep[],
  call: ToolCall,
  question: string,
) {
  const { chapter } = source(owner, revision, steps, call);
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
  return JSON.stringify({
    作者要求: question,
    作者原话: quotes,
    卷: chapter.volume,
    章题: chapter.title,
    原文: chapter.body,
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
  const content = call.name === "write_prose" ? answer : call.args.content;
  if (
    typeof content !== "string" ||
    !content.trim() ||
    content.length > 12000 ||
    chapter.body === content ||
    (call.name !== "write_prose" &&
      (call.name !== "save_draft" || !question.includes(content)))
  )
    throw Error("候选不符合作者要求");
  const taken = new Set([
    ...owner.chapters.map((c) => c.agentKey),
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
    revision: {
      key,
      base: fingerprint(chapter),
      title,
      verbatim: call.name === "save_draft",
    },
  };
}
export function createRevisions(session: Session, thread: () => string) {
  const { b, edit, ready, failed } = session;
  function target(r: Run) {
    if (
      !r.revision ||
      r.applied ||
      r.revision.declined ||
      !r.turn ||
      r.turn.removed ||
      r.turn.thread !== thread() ||
      !b().runs.includes(r)
    )
      return;
    return b().chapters.find((c) => c.agentKey === r.revision!.key);
  }
  function matches(r: Run) {
    const c = target(r);
    return (
      !!c && !activeFormat(c) && !c.rich && r.revision!.base === fingerprint(c)
    );
  }
  function decide(r: Run, accept: boolean) {
    if (
      !ready() ||
      failed() ||
      !r.revision ||
      !r.turn ||
      r.turn.removed ||
      r.turn.thread !== thread() ||
      !b().runs.includes(r) ||
      r.applied ||
      r.revision.declined
    )
      return;
    if (!accept) {
      edit(() => {
        r.revision!.declined = true;
      });
      return;
    }
    const c = target(r);
    if (!c || !matches(r)) return;
    edit(() => {
      snapshot(c);
      write(c, r.output, new Date(), !r.revision!.verbatim);
      r.applied = true;
    });
  }
  return { target, matches, decide };
}
