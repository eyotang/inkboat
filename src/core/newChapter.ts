import {
  volumeOrder,
  chapter,
  snapshot,
  write,
  type Library,
} from "./library.ts";
import { blank } from "./queue.ts";
import { validChapterTitle, type NewChapterProposal } from "./agentTurns.ts";
import type { Run } from "./writing.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];

function blocked(message: string) {
  return { ready: false as const, stage: "continuity", message };
}

// Use the same volume order as the directory, including empty volumes.
// Never sort the author's chapters as a side effect of placing a proposal.
export function chapterEnd(owner: Book, except?: Run, requested?: unknown) {
  const volumes = volumeOrder(owner);
  const volumeId = requested === undefined ? String(volumes.length) : requested;
  if (
    typeof volumeId !== "string" ||
    !/^[1-9]\d*$/.test(volumeId) ||
    Number(volumeId) > volumes.length
  )
    return {
      ready: false as const,
      stage: "volume",
      message: "所选分卷不存在，请重新读取当前作品目录。",
    };
  const order = Number(volumeId) - 1;
  const volume = volumes[order];
  if (!volume?.trim()) return blocked("请先在当前作品创建分卷。");
  const chapters = owner.chapters;
  const ranks = new Map(volumes.map((name, i) => [name, i]));
  let at = chapters.length;
  for (let i = 0; i < chapters.length; i++) {
    if (ranks.get(chapters[i].volume)! > order) {
      if (at === chapters.length) at = i;
    } else if (i >= at) return blocked("目录与分卷次序不一致，请先整理目录。");
  }
  const last = chapters.findLast((c) => c.volume === volume);
  if (last && last !== chapters[at - 1])
    return blocked("目录与分卷次序不一致，请先整理目录。");
  if (last?.step) return blocked("卷末正在逐章写作，请先处理该章。");
  const fill = last && blank(last) ? last : undefined;
  // Preparation and adoption must follow the same text past reserved slots.
  const prior = chapters.slice(0, at);
  const previous = prior.filter((c) => !blank(c)).slice(-2);
  const predecessor = previous.at(-1);
  for (const r of owner.runs) {
    if (r === except || r.applied || !r.turn || r.turn.removed) continue;
    if (r.turn.newChapter && !r.turn.newChapter.declined)
      return blocked("还有未采用的新章候选，请先采用或放弃。");
    if (
      r.revision &&
      !r.revision.declined &&
      (fill?.agentKey === r.revision.key ||
        predecessor?.agentKey === r.revision.key)
    )
      return blocked("卷末有未采用的改稿候选，请先确定前章版本。");
  }
  const placement: NewChapterProposal["placement"] = fill ? "fill" : "append";
  return {
    ready: true as const,
    volume,
    volumeId,
    placement,
    fill,
    previous,
    at,
  };
}
export type ChapterEnd = Extract<
  ReturnType<typeof chapterEnd>,
  { ready: true }
>;

function tail(text: string) {
  return text.slice(-6000).replace(/^[\uDC00-\uDFFF]/, "");
}
export function prepareChapter(
  owner: Book,
  references: unknown,
  requested?: unknown,
) {
  const end = chapterEnd(owner, undefined, requested);
  if (!end.ready) return end;
  const { volume, volumeId, placement, previous, fill } = end;
  return {
    ready: true,
    volumeId,
    volume,
    placement,
    本章规划: fill?.prosePlan,
    位置: fill ? "填入空白章《" + fill.title + "》" : "追加卷末",
    跨卷提示: previous.some((c) => c.volume !== volume)
      ? "以下前文包含其他分卷的正式正文，确认后将一并发送。"
      : undefined,
    前文: previous.map((c) => ({
      chapterId: String(owner.chapters.indexOf(c) + 1),
      卷名: c.volume,
      章题: c.title,
      正文: tail(c.body),
      仅末尾: c.body.length > 6000,
    })),
    作品设定: owner.notes.slice(0, 4000).replace(/[\uD800-\uDBFF]$/, ""),
    作品资料: references,
    末尾约束:
      "承接所选卷末之前最近的正式情节，保留已发生的事实、人物所知及未解线索。遵守作者指定的停笔处，不重复前文，不改写旧章。",
  };
}

// The preview is bounded for transfer. The local conflict check uses complete
// preceding chapters, including their formatting, even beyond the excerpt.
export function chapterSource(
  owner: Book,
  end: ChapterEnd,
  references: string,
) {
  const describe = (c: Chapter) => [
    c.volume,
    c.title,
    c.body,
    c.edited,
    c.rich,
    c.formatted?.doc,
    c.agentKey,
    ...(c.prosePlan ? [c.prosePlan] : []),
  ];
  return JSON.stringify([
    owner.localBookId,
    owner.name,
    owner.notes,
    owner.chapters.length,
    volumeOrder(owner),
    end.volume,
    end.placement,
    end.fill && describe(end.fill),
    end.previous.map(describe),
    references,
    // Preserve fingerprints of pending final-volume drafts from older libraries.
    ...(end.at < owner.chapters.length ? [end.at] : []),
  ]);
}

export function checkNewChapter(title: unknown, content: unknown) {
  if (
    !validChapterTitle(title) ||
    typeof content !== "string" ||
    !content.trim() ||
    content.length > 150000
  )
    throw Error("请核对新章标题与正文");
  return { title: title.trim(), content };
}

export function destinationTitle(_owner: Book, end: ChapterEnd, title: string) {
  // Preserve author-supplied titles on reserved chapters.
  if (
    end.fill &&
    end.fill.title !== chapter(end.at).title &&
    end.fill.title.trim()
  )
    return end.fill.title;
  return title;
}

export function matchingEnd(
  owner: Book,
  run: Run,
  hash: (source: string) => string,
  references: string,
) {
  const d = run.turn?.newChapter;
  if (
    !d ||
    run.applied ||
    d.declined ||
    run.turn?.removed ||
    !owner.runs.includes(run)
  )
    return;
  const end = chapterEnd(owner, run, d.volumeId);
  if (
    !end.ready ||
    end.volume !== d.volume ||
    end.volumeId !== d.volumeId ||
    end.placement !== d.placement
  )
    return;
  if (d.base === hash(chapterSource(owner, end, references))) return end;
  // Old candidates were restricted to the final volume and did not read
  // preceding volumes. Only those records can use their original fingerprint.
  if (!d.continuity && d.volumeId === String(volumeOrder(owner).length)) {
    const legacy = {
      ...end,
      previous: end.previous.filter((c) => c.volume === end.volume),
    };
    if (d.base === hash(chapterSource(owner, legacy, references)))
      return legacy;
  }
}
export function adoptChapter(
  owner: Book,
  run: Run,
  hash: (source: string) => string,
  references: string,
) {
  const d = run.turn?.newChapter;
  const end = matchingEnd(owner, run, hash, references);
  if (!end || !d) return false;
  const { title, content } = checkNewChapter(d.title, run.output);
  if (d.verbatim && !run.turn!.question.includes(content)) return false;
  const target = end.fill ?? {
    ...chapter(end.at + 1),
    created: Date.now(),
    volume: end.volume,
  };
  if (end.fill) snapshot(target);
  if (d.plan && !target.prosePlan?.summary.trim())
    target.prosePlan = {
      ...target.prosePlan,
      detail: target.prosePlan?.detail ?? "",
      expanded: target.prosePlan?.expanded ?? false,
      summary: d.plan.summary,
      planMeta: target.prosePlan?.planMeta ?? {
        source: "agent",
        beats: d.plan.beats,
        characters: [],
      },
    };
  target.title = destinationTitle(owner, end, title);
  write(
    target,
    content,
    new Date(),
    !d.verbatim && !run.turn?.draftEdit?.manual,
  );
  if (!end.fill) owner.chapters.splice(end.at, 0, target);
  owner.index = owner.chapters.indexOf(target);
  run.applied = true;
  return true;
}
