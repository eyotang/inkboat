import { memoryAnchor, memoryOrder, type AgentMemory } from "./agentMemory.ts";

export type MemoryReview = {
  hours: 0 | 1 | 24;
  checked: number;
  issues: { book: number; id: string; revision: number; reason: "重复" | "章节缺失" }[];
};
type ReviewBook = Parameters<typeof memoryAnchor>[0];
type ReviewSource = {
  books: ReviewBook[];
  authorMemories?: AgentMemory[];
  memoryReview?: MemoryReview;
};
export function validateReview(r?: MemoryReview) {
  if (r !== undefined && (!r || ![0,1,24].includes(r.hours) ||
      !Number.isSafeInteger(r.checked) || r.checked < 0 || r.checked > 8640000000000000 ||
      !Array.isArray(r.issues) || r.issues.some(x=>!x || !Number.isSafeInteger(x.book) || x.book < 0 ||
        !Number.isSafeInteger(x.revision) || x.revision < 1 || !["重复","章节缺失"].includes(x.reason) ||
        typeof x.id !== "string" || !/^[a-f0-9-]{36}$/.test(x.id))))
    throw Error("记忆整理记录异常");
}
export function dueReview(review: MemoryReview | undefined, now: number) {
  return !!review?.hours && (now < review.checked || now - review.checked >= review.hours * 3600000);
}
// Never collapse facts across scopes or across different chapter boundaries.
// Review results have no plaintext. Deletion still requires an explicit decision.
export function reviewMemory(lib: ReviewSource, hours: MemoryReview["hours"], checked: number): MemoryReview {
  const issues: MemoryReview["issues"] = [];
  function scan(rows: AgentMemory[] = [], owner?: ReviewBook) {
    const seen=new Set<string>();
    for(const m of [...rows].sort(memoryOrder)){
      const key=JSON.stringify([m.afterChapterKey,m.content.replace(/\s+/gu," ")]);
      const reason=owner && m.afterChapterKey && !memoryAnchor(owner,m) ? "章节缺失" :
        seen.has(key) ? "重复" : undefined;
      if(reason) issues.push({book:owner?.localBookId ?? 0,id:m.id,revision:m.revision,reason});
      seen.add(key);
    }
  }
  scan(lib.authorMemories);
  for(const book of lib.books) scan(book.memories,book);
  return {hours,checked,issues};
}

// The flagged row may be unchanged while its duplicate was deleted or its
// missing chapter restored. Recheck only the displayed scope, never mutate
// the last schedule timestamp or create new issues during a view.
export function currentIssues(data: ReviewSource, owner?: ReviewBook) {
  const review = data.memoryReview;
  if (!review?.issues.length || (owner && !data.books.includes(owner))) return [];
  const scoped = owner ? {books:[owner]} : {books:[], authorMemories:data.authorMemories};
  const current = reviewMemory(scoped, review.hours, review.checked);
  return current.issues.filter(item => review.issues.some(old =>
    old.book === item.book && old.id === item.id &&
    old.revision === item.revision && old.reason === item.reason));
}
