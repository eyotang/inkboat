import type { Card } from "./cards.ts";
import type { Library } from "./library.ts";
import {
  storyKey,
  emptyStories,
  matches,
  storyId,
  type Binding,
  type StoryNode,
} from "./stories.ts";
import { recycledChapters } from "./recycle.ts";
import { scenes, renderPrompt, type PromptEdits } from "./prompts/catalog.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
export type TimelineOperation = "AI提取" | "补全" | "检测";
export type TimelineIdea = {
  title: string;
  timeLabel: string;
  summary: string;
  lineType: string;
};
export type TimelineIssue = {
  title: string;
  message: string;
  suggestion: string;
};
export function timelineRows(book: Book) {
  return book.cards
    .filter((c) => c.kind === "时间线" && !c.removed)
    .sort(
      (a, b) => (a.material?.timeOrder ?? 0) - (b.material?.timeOrder ?? 0),
    );
}
export const timelineBindings = (book: Book, card: Card) =>
  book.stories?.plotBindings.filter((row) =>
    matches(storyKey(card), row.timelineEventId),
  ) ?? [];
// A stored offset identifies a particular occurrence, not the next match
// from the current caret. Older imports without offsets must be unambiguous.
export function timelineAnchor(body: string, link: Binding) {
  const text = link.anchorText;
  if (!text) return;
  const { anchorStart: start, anchorEnd: end } = link;
  if (start == null && end == null) {
    const pos = body.indexOf(text);
    return pos >= 0 && body.indexOf(text, pos + 1) === -1 ? pos : undefined;
  }
  const pos = start ?? end! - text.length;
  if (
    !Number.isSafeInteger(pos) ||
    pos < 0 ||
    (end != null && pos + text.length !== end)
  )
    return;
  if (body.startsWith(text, pos)) return pos;
}
export function timelineChapter(book: Book, id?: string | number | null) {
  if (id == null || id === "") return;
  return book.chapters.find((c) => matches(storyKey(c), id));
}
export function timelineChapterLabel(book: Book, id?: string | number | null) {
  if (id == null || id === "") return "未关联章节";
  const current = timelineChapter(book, id);
  if (current) return current.title;
  const other = recycledChapters(book).find((c) => matches(storyKey(c), id));
  return other ? "已回收 · " + other.title : "关联章节暂不可用";
}
export function eventForm(book: Book, card?: Card, idea?: TimelineIdea) {
  const meta = card?.material;
  const rows = timelineRows(book);
  const chapter = card
    ? timelineChapter(book, meta?.chapterId)
    : book.chapters[book.index];
  const lookup = (kind: Card["kind"], ids: string[] | undefined) =>
    book.cards.filter((c) => c.kind === kind && ids?.includes(storyKey(c)));
  return {
    card,
    title: card?.title ?? idea?.title ?? "",
    summary: card?.content ?? idea?.summary ?? "",
    lineType: meta?.lineType ?? idea?.lineType ?? "main",
    timeLabel: card?.event?.timeLabel ?? idea?.timeLabel ?? "",
    timePoint: card?.event?.timePoint ?? "",
    timeOrder: String(
      meta?.timeOrder ?? (rows.at(-1)?.material?.timeOrder ?? 0) + 10,
    ),
    location: card?.event?.location ?? "",
    cause: card?.event?.cause ?? "",
    effect: card?.event?.effect ?? "",
    note: card?.event?.note ?? "",
    conflictLevel: meta?.conflictLevel ?? 0,
    chapter,
    // Preserve links into the recycle bin until the author explicitly detaches.
    retainedChapterId: chapter ? undefined : (meta?.chapterId ?? undefined),
    line: card
      ? String(
          book.stories?.timelineLinks.find((link) =>
            matches(link.eventId, storyKey(card)),
          )?.storylineId ?? "",
        )
      : "",
    characters: lookup("角色", meta?.characterIds),
    settings: lookup("设定", meta?.settingIds),
    related: book.cards.filter(
      (c) => c.kind === "时间线" && card?.links?.some((l) => l.to === c.node),
    ),
    parallel: [] as { title: string; lineType: string }[],
  };
}
export type EventForm = ReturnType<typeof eventForm>;
function key(book: Book, item: Card | Chapter) {
  if (storyKey(item)) return storyKey(item);
  const used = new Set(
    [...book.chapters, ...recycledChapters(book), ...book.cards].map(storyKey),
  );
  let id = 1;
  while (used.has("time:" + id)) id++;
  return (item.storyKey = "time:" + id);
}
function node(book: Book, card: Card) {
  if (card.node !== undefined) return card.node;
  const used = new Set(book.cards.map((c) => c.node));
  let id = 1;
  while (used.has(id)) id++;
  return (card.node = id);
}
function reorder(book: Book, rows: Card[]) {
  let index = 0;
  book.cards = book.cards.map((c) =>
    c.kind === "时间线" && !c.removed ? rows[index++] : c,
  );
}
export function moveEvent(book: Book, from: Card, to: Card) {
  const rows = timelineRows(book),
    i = rows.indexOf(from),
    j = rows.indexOf(to);
  if (i < 0 || j < 0 || i === j) return;
  rows.splice(i, 1);
  rows.splice(j, 0, from);
  rows.forEach((item, n) => {
    (item.material ??= {}).timeOrder = (n + 1) * 10;
  });
  reorder(book, rows);
}
export function checkEvent(book: Book, d: EventForm) {
  if (!d.title.trim()) return "请填写事件名称";
  if (!d.timeLabel.trim()) return "请填写时间标记";
  if (
    !/^\d+$/.test(d.timeOrder) ||
    !Number.isSafeInteger(Number(d.timeOrder) + d.parallel.length)
  )
    return "请填写有效的时间顺序";
  if (d.parallel.some((p) => !p.title.trim())) return "请填写并列事件标题";
  if (
    (d.card &&
      (!book.cards.includes(d.card) ||
        d.card.removed ||
        d.card.kind !== "时间线")) ||
    (d.retainedChapterId != null &&
      d.retainedChapterId !== d.card?.material?.chapterId) ||
    (d.chapter && !book.chapters.includes(d.chapter)) ||
    (d.line && !book.stories?.storylines.some((l) => matches(l.id, d.line))) ||
    [...d.characters, ...d.settings, ...d.related].some(
      (c) => !book.cards.includes(c) || c === d.card,
    )
  )
    return "关联资料已变化，请重新打开节点";
  return "";
}
export function saveEvent(book: Book, d: EventForm) {
  const err = checkEvent(book, d);
  if (err) throw Error(err);
  const next = (
    title: string,
    lineType: string,
    order: number,
    current?: Card,
  ) => {
    const item: Card = current ?? {
      kind: "时间线",
      title: "",
      content: "",
      removed: false,
    };
    if (!current) book.cards.push(item);
    item.title = title.trim();
    item.material = { ...item.material, lineType, timeOrder: order };
    item.event = {
      ...item.event,
      timeLabel: d.timeLabel.trim(),
      timePoint: d.timePoint,
    };
    if (d.chapter) item.material.chapterId = key(book, d.chapter);
    else if (current?.material?.chapterId != null && !d.retainedChapterId)
      item.material.chapterId = null;
    return item;
  };
  const card = next(d.title, d.lineType, Number(d.timeOrder), d.card);
  card.content = d.summary;
  Object.assign(card.event!, {
    location: d.location,
    cause: d.cause,
    effect: d.effect,
    note: d.note,
  });
  const m = card.material!;
  m.conflictLevel = d.conflictLevel;
  m.characterIds = d.characters.map((c) => key(book, c));
  m.settingIds = d.settings.map((c) => key(book, c));
  if (d.related.length || card.links) {
    node(book, card);
    card.links = d.related.map((other) => {
      const to = node(book, other);
      return card.links?.find((l) => l.to === to) ?? { to, label: "关联" };
    });
  }
  const graph = book.stories;
  const oldLine = graph?.timelineLinks.find((l) =>
    matches(l.eventId, storyKey(card)),
  )?.storylineId;
  if (graph && d.line !== String(oldLine ?? "")) {
    graph.timelineLinks = graph.timelineLinks.filter(
      (l) => !matches(l.eventId, storyKey(card)),
    );
    if (d.line)
      graph.timelineLinks.push({
        storylineId: d.line,
        eventId: key(book, card),
      });
  }
  d.parallel.forEach((row, i) =>
    next(row.title, row.lineType, Number(d.timeOrder) + i + 1),
  );
  reorder(book, timelineRows(book));
  return card;
}
export function bindEvent(
  book: Book,
  item: Card,
  story: StoryNode | undefined,
  range?: { chapter: Chapter; body: string; start: number; end: number } | null,
) {
  const anchor =
    range &&
    book.chapters.includes(range.chapter) &&
    range.body === range.chapter.body &&
    range.start >= 0 &&
    range.end > range.start &&
    range.end <= range.body.length
      ? range
      : undefined;
  if (
    !book.cards.includes(item) ||
    item.removed ||
    item.kind !== "时间线" ||
    (!story && !anchor) ||
    (story && !book.stories?.storylineNodes.includes(story))
  )
    return false;
  const graph = (book.stories ??= emptyStories()),
    id = key(book, item);
  const chapterId = anchor
    ? key(book, anchor.chapter)
    : (item.material?.chapterId ?? null);
  if (
    timelineBindings(book, item).some(
      (row) =>
        String(row.storylineNodeId ?? "") === String(story?.id ?? "") &&
        String(row.chapterId ?? "") === String(chapterId ?? "") &&
        (row.anchorStart ?? null) === (anchor?.start ?? null) &&
        (row.anchorEnd ?? null) === (anchor?.end ?? null) &&
        (!anchor ||
          row.anchorText === anchor.body.slice(anchor.start, anchor.end)),
    )
  )
    return false;
  const now = new Date().toISOString();
  graph.plotBindings.push({
    id: storyId(graph),
    userId: "guest",
    timelineEventId: id,
    storylineNodeId: story ? String(story.id) : null,
    chapterId,
    anchorText: anchor?.body.slice(anchor.start, anchor.end) ?? "",
    anchorStart: anchor?.start ?? null,
    anchorEnd: anchor?.end ?? null,
    createTime: now,
    updateTime: now,
  });
  return true;
}
export function timelinePrompt(
  edits: PromptEdits,
  mode: TimelineOperation,
  chapter: Chapter,
  rows: Card[],
) {
  const scene = scenes.find((s) => s.id === "structured-analysis")!;
  const text = (name: string) =>
    edits[scene.id + "." + name]?.text ??
    scene.slots.find((s) => s.key === name)!.defaultText;
  const shape = text(mode === "检测" ? "timelineIssueShape" : "timelineShape");
  const instruction = text(
    mode === "检测"
      ? "timelineCheck"
      : mode === "补全"
        ? "timelineFill"
        : "timelineExtract",
  );
  const source =
    mode === "AI提取"
      ? { title: chapter.title, body: chapter.body }
      : rows.map((c) => ({
          title: c.title,
          summary: c.content,
          timeLabel: c.event?.timeLabel,
          lineType: c.material?.lineType,
        }));
  return [
    renderPrompt(text("system"), { JSON形状: shape }),
    instruction,
    JSON.stringify(source),
  ].join("\n");
}
export function timelineAnswer(mode: TimelineOperation, output: string) {
  const data = JSON.parse(
    output
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, ""),
  );
  const rows = mode === "检测" ? data.issues : data.events;
  if (!Array.isArray(rows) || rows.length > 80) throw Error("建议格式异常");
  const ideas: TimelineIdea[] = [],
    issues: TimelineIssue[] = [];
  function str(v: unknown) {
    if (typeof v !== "string" || !v.trim() || v.length > 8000)
      throw Error("建议字段异常");
    return v.trim();
  }
  for (const row of rows) {
    const title = str(row.title);
    if (mode === "检测")
      issues.push({
        title,
        message: str(row.message),
        suggestion: str(row.suggestion),
      });
    else {
      if (!["main", "branch"].includes(row.lineType))
        throw Error("线路类型异常");
      ideas.push({
        title,
        summary: str(row.summary),
        lineType: row.lineType,
        timeLabel: str(row.timeLabel),
      });
    }
  }
  return { ideas, issues };
}
