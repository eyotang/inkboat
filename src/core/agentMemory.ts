export type MemoryScope = "book" | "author";
export type AgentMemory = {
  id: string;
  scope: MemoryScope;
  content: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  source: "manual" | "confirmed";
  sessionId: string;
  afterChapterKey?: string;
};
type Chapter = { title: string; memoryKey?: string };
type Owner = {
  localBookId: number;
  chapters: Chapter[];
  memories?: AgentMemory[];
};
type Library = { books: Owner[]; authorMemories?: AgentMemory[] };
type Arguments = Record<string, unknown>;
export const memoryId = {
  type: "string",
  pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
};
const idPattern = new RegExp(memoryId.pattern);
const isId = (v: unknown): v is string =>
  typeof v === "string" && idPattern.test(v);
function content(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    Array.from(value.trim()).length > 1200
  )
    throw Error("每条记忆需为 1—1200 字");
  return value.trim();
}
export function validateMemories(
  rows: AgentMemory[] | undefined,
  scope: MemoryScope,
  author: AgentMemory[] = [],
) {
  if (rows === undefined) return;
  if (!Array.isArray(rows) || rows.length > 100) throw Error("记忆列表异常");
  const ids = new Set(author.map((m) => m.id));
  for (const m of rows) {
    if (
      !m ||
      !isId(m.id) ||
      ids.has(m.id) ||
      m.scope !== scope ||
      m.content !== content(m.content) ||
      (m.source !== "manual" && m.source !== "confirmed") ||
      typeof m.sessionId !== "string" ||
      !Number.isSafeInteger(m.revision) ||
      m.revision < 1 ||
      !Number.isSafeInteger(m.createdAt) ||
      !Number.isSafeInteger(m.updatedAt) ||
      (m.afterChapterKey !== undefined &&
        (scope !== "book" || !isId(m.afterChapterKey)))
    )
      throw Error("记忆数据异常");
    ids.add(m.id);
  }
}
export function validateMemoryKey(key: string | undefined, taken: Set<string>) {
  if (key === undefined) return;
  if (!isId(key) || taken.has(key)) throw Error("记忆绑定章节异常");
  taken.add(key);
}
export function memoryArguments(args: Arguments, deleting: boolean) {
  const { scope, id, afterChapterId } = args;
  if ((deleting || id !== undefined) && !isId(id)) throw Error("记忆编号无效");
  if (deleting) return;
  if (scope !== "author" && scope !== "book") throw Error("记忆范围无效");
  content(args.content);
  if (
    afterChapterId !== undefined &&
    (scope !== "book" ||
      typeof afterChapterId !== "string" ||
      !/^[1-9]\d*$/.test(afterChapterId))
  )
    throw Error("章节更正需要绑定作品及有效章节");
}
export function memoryOrder(a: AgentMemory, b: AgentMemory) {
  return b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
}
export function memoryAnchor(owner: Owner, row: AgentMemory) {
  if (!row.afterChapterKey) return;
  return owner.chapters.find((c) => c.memoryKey === row.afterChapterKey);
}
// Keep local session IDs, chapter keys and any unrecognised fields off the wire.
export function memoryItems(owner: Owner, author: AgentMemory[], term: string) {
  const matches = [...author, ...(owner.memories ?? [])]
    .filter((m) => m.content.toLowerCase().includes(term))
    .sort(memoryOrder);
  const items = [];
  let chars = 0;
  for (const row of matches) {
    chars += Array.from(row.content).length;
    if (chars > 18000) break;
    const anchor = memoryAnchor(owner, row);
    items.push({
      id: row.id,
      scope: row.scope,
      bookId: row.scope === "book" ? String(owner.localBookId) : "",
      content: row.content,
      revision: row.revision,
      source: row.source,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      afterChapterId: anchor
        ? String(owner.chapters.indexOf(anchor) + 1)
        : undefined,
      afterChapterTitle: anchor?.title,
      missingChapter: row.afterChapterKey && !anchor ? true : undefined,
    });
  }
  return {
    items,
    total: matches.length,
    omitted: matches.length - items.length,
  };
}
export type MemoryChange = {
  scope: MemoryScope;
  content: string;
  deleting: boolean;
  old?: AgentMemory;
  anchor?: Chapter;
};
export function memoryChange(
  data: Library,
  owner: Owner,
  args: Arguments,
  deleting: boolean,
  observed?: { id: string; revision: number }[],
): MemoryChange {
  memoryArguments(args, deleting);
  if (!data.books.includes(owner)) throw Error("作品不存在或已删除");
  const author = data.authorMemories ?? [];
  const book = owner.memories ?? [];
  const old = [...author, ...book].find((m) => m.id === args.id);
  if (
    args.id !== undefined &&
    (!old ||
      !observed?.some((o) => o.id === old.id && o.revision === old.revision))
  )
    throw Error("请先重新读取要修改的记忆");
  const scope = deleting ? old!.scope : (args.scope as MemoryScope);
  if (old && old.scope !== scope)
    throw Error("不能改变已有记忆的范围，请新建另一条");
  if (!old && (scope === "book" ? book : author).length >= 100)
    throw Error("此范围已有 100 条记忆，请先整理已有内容");
  const anchor =
    args.afterChapterId !== undefined
      ? owner.chapters[Number(args.afterChapterId) - 1]
      : old && memoryAnchor(owner, old);
  if (!deleting && (args.afterChapterId || old?.afterChapterKey) && !anchor)
    throw Error("更正所指的章节不属于当前作品");
  return {
    scope,
    old,
    deleting,
    anchor,
    content: deleting ? old!.content : content(args.content),
  };
}
export function applyMemory(
  data: Library,
  owner: Owner,
  change: MemoryChange,
  newId: () => string,
  sessionId?: string,
) {
  const { scope, old, deleting, anchor } = change;
  const rows =
    (scope === "author" ? data.authorMemories : owner.memories) ?? [];
  if (
    !data.books.includes(owner) ||
    (old && !rows.includes(old)) ||
    (deleting && !old) ||
    (anchor && !owner.chapters.includes(anchor))
  )
    throw Error("记忆已改变，请重新读取后确认");
  if (deleting) {
    rows.splice(rows.indexOf(old!), 1);
    return { deleted: true, id: old!.id };
  }
  const now = Date.now();
  const next: AgentMemory = {
    id: old?.id ?? newId(),
    scope,
    content: change.content,
    revision: (old?.revision ?? 0) + 1,
    source: sessionId === undefined ? "manual" : "confirmed",
    sessionId: sessionId ?? "",
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    afterChapterKey: anchor ? (anchor.memoryKey ?? newId()) : undefined,
  };
  const updated = [next, ...rows.filter((m) => m !== old)];
  validateMemories(updated, scope, scope === "book" ? data.authorMemories : []);
  if (scope === "author") {
    if (data.books.some((b) => b.memories?.some((m) => m.id === next.id)))
      throw Error("记忆编号冲突，请重试");
    data.authorMemories = updated;
  } else {
    if (anchor) anchor.memoryKey = next.afterChapterKey;
    owner.memories = updated;
  }
  return { id: next.id, revision: next.revision, scope };
}
