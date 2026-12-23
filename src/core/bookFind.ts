import {
  activeFormat,
  sameJson,
  snapshot,
  type Library,
  type DocumentNode,
} from "./library.ts";
import { directoryGroups } from "./directorySearch.ts";
import { textBlocks } from "./textBlocks.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];

// Body offsets are native UTF-16 indices. A paragraph boundary or hard break
// breaks the text run, but an inline mark doesn't.
export function matchOffsets(body: string, query: string) {
  const found: number[] = [];
  if (!query || /[\r\n]/.test(query)) return found;
  for (
    let i = body.indexOf(query);
    i >= 0;
    i = body.indexOf(query, i + query.length)
  )
    found.push(i);
  return found;
}

// The reference implementation applies the edits right-to-left. A caret at the left edge
// stays there. A selected match collapses after the newly inserted text.
export function replacementRange(
  range: { start: number; end: number },
  starts: readonly number[],
  size: number,
  inserted: number,
) {
  let { start, end } = range;
  for (let i = starts.length - 1; i >= 0; i--) {
    const from = starts[i];
    if (from >= end) continue;
    const map = (p: number) =>
      p <= from ? p : p <= from + size ? from + inserted : p + inserted - size;
    start = map(start);
    end = map(end);
    if (inserted && end === from + inserted) start = end;
  }
  return { start, end };
}

// Batch replacement also protects paused drafts and the version awaiting
// review. A single history restore instead follows the live chapter lock.
export function protectedHistory(owner: Book, c: Chapter) {
  return (
    !!c.step ||
    !!(
      c.workflowIncomplete &&
      (!c.workflowId || owner.workflow?.currentChapterId !== c.workflowId)
    ) ||
    !!(
      (c.rich || c.formatted) &&
      (!activeFormat(c) || !textBlocks(c.formatted!.doc, c.body).length)
    )
  );
}
export function protectedChapter(owner: Book, c: Chapter) {
  const t = owner.workflow;
  return (
    protectedHistory(owner, c) ||
    !!c.workflowIncomplete ||
    !!(
      t &&
      c.workflowId &&
      c.workflowId === t.currentChapterId &&
      ["queued", "running", "review_required"].includes(t.status)
    )
  );
}

// Legacy imports can have distinct rich and formatted trees. Retain the
// marks/attributes as well as node identity during a confirmation dialog.
function markup(c: Chapter) {
  if (!c.rich && !c.formatted) return null;
  return JSON.stringify(
    c.formatted?.doc === c.rich
      ? [c.formatted?.body, c.rich]
      : [c.formatted, c.rich],
  );
}

function state(owner: Book, chapter: Chapter) {
  const { body, title, volume, rich, formatted, edited } = chapter;
  return {
    chapter,
    body,
    title,
    volume,
    rich,
    formatted,
    edited,
    markup: markup(chapter),
    readOnly: protectedChapter(owner, chapter),
  };
}
type Revision = ReturnType<typeof state>;
export type MatchGroup = Revision & {
  offsets: number[];
  first: number;
  before: string;
  after: string;
};
export interface BookMatches {
  owner: Book;
  query: string;
  revisions: Revision[];
  groups: MatchGroup[];
  total: number;
}
// A restored or imported manuscript may interleave chapters from different
// volumes. Navigation and replacement must agree with the visible directory.
function inDirectoryOrder(owner: Book) {
  return directoryGroups(owner, "").flatMap((group) =>
    group.rows.map((i) => owner.chapters[i]),
  );
}
export function bookIndex(
  owner: Book,
  query: string,
  chapters = inDirectoryOrder(owner),
) {
  const result: BookMatches = {
    owner,
    query,
    revisions: chapters.map((c) => state(owner, c)),
    groups: [],
    total: 0,
  };
  const scan = (revision: Revision) => {
    const body = revision.body,
      offsets = matchOffsets(body, query);
    if (!offsets.length) return;
    const start = offsets[0],
      end = start + query.length;
    let left = Math.max(0, start - 24),
      right = Math.min(body.length, end + 40);
    if (left > 0 && /[\uDC00-\uDFFF]/.test(body.charAt(left))) left--;
    if (/[\uDC00-\uDFFF]/.test(body.charAt(right))) right++;
    result.groups.push({
      ...revision,
      offsets,
      first: result.total,
      before: body.slice(left, start).replace(/\s+/g, " "),
      after: body.slice(end, right).replace(/\s+/g, " "),
    });
    result.total += offsets.length;
  };
  return { result, scan };
}
export function searchMatches(
  owner: Book,
  query: string,
  chapters = inDirectoryOrder(owner),
) {
  const { result, scan } = bookIndex(owner, query, chapters);
  result.revisions.forEach(scan);
  return result;
}
export function unchanged(
  index: BookMatches,
  owner: Book,
  chapters = inDirectoryOrder(owner),
) {
  return (
    index.owner === owner &&
    chapters.length === index.revisions.length &&
    index.revisions.every((r, i) => {
      const c = chapters[i];
      return (
        c === r.chapter &&
        c.body === r.body &&
        c.formatted === r.formatted &&
        c.rich === r.rich &&
        c.title === r.title &&
        c.volume === r.volume &&
        c.edited === r.edited &&
        markup(c) === r.markup &&
        protectedChapter(owner, c) === r.readOnly
      );
    })
  );
}

export function adjacentMatch(
  result: BookMatches,
  c: Chapter,
  local: number,
  dir: 1 | -1,
) {
  const group = result.groups.find((g) => g.chapter === c);
  if (!result.total) return null;
  const next = group
    ? (group.first +
        Math.min(local, group.offsets.length - 1) +
        dir +
        result.total) %
      result.total
    : dir === 1
      ? 0
      : result.total - 1;
  for (const g of result.groups)
    if (next < g.first + g.offsets.length)
      return { chapter: g.chapter, index: next - g.first };
  return null;
}

// Rebuild only affected inline runs. A reverse loop over replace() would
// reparse a whole marked manuscript once per hit and can lose nested lists.
function replaceMarked(
  doc: DocumentNode,
  body: string,
  starts: number[],
  size: number,
  value: string,
) {
  const blocks = textBlocks(doc, body);
  if (!blocks.length || /[\r\n]/.test(value))
    throw Error("该章的排版暂不支持此替换");
  const changed = new Map<DocumentNode, DocumentNode>();
  let at = 0;
  for (const block of blocks) {
    if (at === starts.length) break;
    if (starts[at] >= block.offset + block.text.length) continue;
    const content: DocumentNode[] = [];
    function add(n: DocumentNode) {
      if (n.type === "text" && !n.text) return;
      const last = content.at(-1);
      if (
        last?.type === "text" &&
        n.type === "text" &&
        sameJson({ ...last, text: "" }, { ...n, text: "" })
      )
        content[content.length - 1] = { ...last, text: last.text! + n.text! };
      else content.push(n);
    }
    let pos = block.offset,
      skip = pos;
    for (const run of block.node.content ?? []) {
      if (run.type === "hardBreak") {
        add(run);
        pos++;
        continue;
      }
      const end = pos + run.text!.length;
      let cursor = Math.max(pos, skip);
      const pieces: string[] = [];
      while (at < starts.length && starts[at] < end) {
        const start = starts[at++];
        if (start < cursor || start + size > block.offset + block.text.length)
          throw Error("该匹配位置已变化，请重新搜索");
        pieces.push(run.text!.slice(cursor - pos, start - pos), value);
        skip = cursor = start + size;
      }
      if (cursor < end) pieces.push(run.text!.slice(cursor - pos));
      add({ ...run, text: pieces.join("") });
      pos = end;
    }
    changed.set(block.node, { ...block.node, content });
  }
  if (at !== starts.length) throw Error("无法保留该章排版，请检查正文");
  const map = (n: DocumentNode): DocumentNode =>
    changed.get(n) ?? (n.content ? { ...n, content: n.content.map(map) } : n);
  return map(doc);
}
export function prepareMatches(
  result: BookMatches,
  value: string,
  one?: number,
) {
  if (/[\r\n]/.test(value)) throw Error("替换词不能跨段落");
  if (!result.query || value === result.query || !result.total)
    throw Error("没有可替换的匹配项");
  if (result.groups.some((g) => g.readOnly))
    throw Error(
      "匹配章节中包含生成中、待确认或暂不可替换的正文，请先处理后再替换",
    );
  if (
    one !== undefined &&
    (result.groups.length !== 1 ||
      !Number.isInteger(one) ||
      one < 0 ||
      one >= result.groups[0].offsets.length)
  )
    throw Error("该匹配位置已变化，请重新搜索");
  const size = result.query.length;
  const edits = result.groups.map((g) => {
    const starts = one === undefined ? g.offsets : [g.offsets[one]];
    const body =
      one === undefined
        ? g.body.split(result.query).join(value)
        : g.body.slice(0, starts[0]) + value + g.body.slice(starts[0] + size);
    const rich = g.formatted
      ? replaceMarked(g.formatted.doc, g.body, starts, size, value)
      : null;
    if (rich && !textBlocks(rich, body).length)
      throw Error("无法保留该章排版，请检查正文");
    return { chapter: g.chapter, body, rich, count: starts.length };
  });
  return { result, value, edits };
}
export type Batch = ReturnType<typeof prepareMatches>;
// Check the entire original scope, including chapters with zero matches.
// Snapshot and publish only after every chapter has passed validation.
export function applyMatches(
  batch: Batch,
  owner: Book,
  remark: string,
  keep: number,
  scope = inDirectoryOrder(owner),
) {
  if (!unchanged(batch.result, owner, scope))
    throw Error("替换范围已变化，请重新搜索确认");
  const at = Date.now();
  let count = 0;
  for (const { chapter: c, body, rich, count: n } of batch.edits) {
    snapshot(c, remark, at, keep);
    c.body = body;
    c.rich = rich;
    c.formatted = rich ? { doc: rich, body } : null;
    c.edited = at;
    c.listen = 0;
    count += n;
  }
  return count;
}
