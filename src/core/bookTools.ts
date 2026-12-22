import { chapterDraftLimit } from "./revisionFormat.ts";
import { toolNames, type ToolCall } from "./toolCatalog.ts";
import { parseCall } from "./toolCall.ts";
import { readStyleExamples } from "./styleExamples.ts";
import { isRanking } from "./rankingTools.ts";
import { materialVolumes } from "./materialVolumes.ts";
import { materialReferences } from "./materialIndex.ts";
import { searchResources, readResource } from "./resourceTools.ts";
import type { WritingResourceRecord } from "./piResources.ts";
import { readSkill } from "./skillTools.ts";
import type { Skill } from "./skills.ts";
import { readBreakdown } from "./readBreakdown.ts";
import { prepareChapter } from "./newChapter.ts";
import { draftRef } from "./drafts.ts";
import { memoryItems, type AgentMemory } from "./agentMemory.ts";
import { volumeOrder, type book } from "./library.ts";
import type { Card } from "./cards.ts";

export {
  toolNames,
  bookTools,
  toolArgumentLimit,
  type ToolCall,
  type ToolStep,
  type ToolReply,
} from "./toolCatalog.ts";
export { parseCall } from "./toolCall.ts";
type Book = ReturnType<typeof book>;
function clip(text: string, max: number) {
  if (text.length <= max) return text;
  return text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") + "…";
}
export function readsDirectory(call: ToolCall) {
  return (
    call.name === "list_chapters" ||
    (call.name === "read_book" && call.args.view === "chapters")
  );
}
export function toolTitle(call: ToolCall) {
  if (call.args.draftId) return "修改候选";
  if (call.name === "write_prose" && call.args.standalone)
    return call.args.standalone === "text" ? "独立文本改稿" : "创作短篇";
  if (call.name === "write_prose" && call.args.selection) return "改写选段";
  if (call.name === "write_prose" && call.args.volumeId) return "生成新章候选";
  if (readsDirectory(call)) return toolNames.list_chapters;
  if (call.name === "read_book") {
    if (call.args.view === "references") return toolNames.read_references;
    if (call.args.view === "drafts") return "候选状态";
    if (call.args.view === "state") return "会话进展";
  }
  return toolNames[call.name];
}
export function executeBookTool(
  owner: Book,
  cards: Card[],
  call: ToolCall,
  version = 0,
  thread?: string,
  authorMemories: AgentMemory[] = [],
  resources: WritingResourceRecord[] = [],
  books: Book[] = [owner],
  hash?: (s: string) => string,
  selectedSkill?: Skill | null,
): string {
  const { name, args } = parseCall(call.id, call.name, call.args);
  if (name === "read_style_examples")
    return readStyleExamples(owner, resources, args, hash);
  if (name === "read_breakdown") return readBreakdown(books, owner, args, hash);
  if (
    name === "run_breakdown" ||
    name === "run_distillation" ||
    name === "control_task" ||
    name === "reparse_book_attachment" ||
    name === "run_skill_script"
  )
    throw Error("请先在当前会话中核对工具操作");
  if (name === "read") return readSkill(selectedSkill, args.path);
  if (isRanking(name)) throw Error("请在榜单预览中核对范围");
  if (name === "list_books")
    return JSON.stringify(
      books
        .slice()
        .sort(
          (a, b) =>
            (b.profile?.updated ?? 0) - (a.profile?.updated ?? 0) ||
            a.localBookId - b.localBookId,
        )
        .map((b) => ({ id: String(b.localBookId), title: b.name })),
    );
  if (name === "search_writing_resources")
    return searchResources(owner, resources, args);
  if (name === "read_writing_resource")
    return readResource(owner, resources, args);
  const chapters = owner.chapters;
  const volumes = volumeOrder(owner);
  function index(value: unknown) {
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > chapters.length
    )
      throw Error("章号无效");
    return value - 1;
  }
  function byId(id: unknown) {
    if (
      typeof id !== "string" ||
      !/^\d+$/.test(id) ||
      String(Number(id)) !== id
    )
      throw Error("章节编号无效");
    return index(Number(id));
  }
  function entry(i: number) {
    const c = chapters[i];
    return {
      chapterId: String(i + 1),
      volumeId: String(volumes.indexOf(c.volume) + 1),
      卷: clip(c.volume, 60),
      标题: clip(c.title, 100),
      hasPlan: !!c.prosePlan?.summary.trim(),
      hasText: !!c.body.trim(),
      summary: c.prosePlan?.summary
        ? clip(c.prosePlan.summary, 400)
        : undefined,
      planMeta: c.prosePlan?.planMeta,
    };
  }
  if (name === "read_book") {
    const { view = "info", fromChapter, ...filters } = args;
    if (fromChapter !== undefined && view !== "chapters")
      throw Error("仅目录支持起始章号");
    if (view === "chapters" || view === "references")
      return executeBookTool(
        owner,
        cards,
        {
          id: call.id,
          name: view === "chapters" ? "list_chapters" : "read_references",
          args:
            view === "references"
              ? filters
              : fromChapter === undefined
                ? {}
                : { fromChapter },
        },
        version,
        thread,
      );
    if (view === "drafts" || view === "state") {
      const rows = owner.runs.filter(
        (r) => thread && r.turn?.thread === thread && !r.turn.removed,
      );
      const drafts = rows
        .filter(
          (r) =>
            r.revision ||
            r.turn?.skill ||
            r.turn?.newChapter ||
            r.turn?.material ||
            r.turn?.creation,
        )
        .slice(0, 20)
        .map((r) => ({
          ...draftRef(owner, r),
          entity: r.turn?.material?.entity,
          targetId: r.turn?.material?.targetId,
          volumeId: r.turn?.newChapter?.volumeId,
          kind: r.revision
            ? "chapter"
            : r.turn?.newChapter
              ? "new_chapter"
              : r.turn?.material
                ? r.turn.material.origin === "outline"
                  ? "outline"
                  : "entity"
                : r.turn?.creation
                  ? "book"
                  : "skill",
          title: clip(
            r.revision?.title ||
              r.turn?.newChapter?.title ||
              r.turn?.material?.title ||
              r.turn?.creation?.fields.title ||
              r.turn!.skill!.name,
            120,
          ),
          volume: r.turn?.newChapter?.volume,
          chapter: r.revision
            ? owner.chapters.findIndex((c) => c.agentKey === r.revision!.key) +
                1 || null
            : undefined,
          status: r.applied
            ? "saved"
            : (
                  r.revision ||
                  r.turn?.skill ||
                  r.turn?.newChapter ||
                  r.turn?.material ||
                  r.turn?.creation
                )?.declined
              ? "dismissed"
              : "pending_author_confirmation",
        }));
      return JSON.stringify(
        view === "drafts"
          ? { drafts }
          : { activeBook: clip(owner.name, 100), turns: rows.length, drafts },
      );
    }
    if (view !== "info") throw Error("作品查询范围无效");
  }
  switch (name) {
    case "remember_memory":
    case "forget_memory":
      throw Error("记忆变更需要作者确认");
    case "ask_author":
      throw Error("须等待作者回答");
    case "read_book":
      return JSON.stringify({
        作品: clip(owner.name, 100),
        设定: clip(owner.notes, 4000),
        章数: chapters.length,
      });
    case "read_memory": {
      const { query = "" } = args;
      if (typeof query !== "string" || query.length > 120)
        throw Error("记忆检索词无效");
      const term = query.trim().toLowerCase();
      const match = (value: string) =>
        clip(
          term
            ? value
                .split(/\r?\n/)
                .filter((line) => line.toLowerCase().includes(term))
                .join("\n")
            : value,
          3000,
        );
      const { 记忆, 故事状态 } = owner.agentContext;
      const legacy = { 记忆: match(记忆), 故事状态: match(故事状态) };
      if (!authorMemories.length && !owner.memories && (记忆 || 故事状态))
        return JSON.stringify(legacy);
      return JSON.stringify({
        ...legacy,
        ...memoryItems(owner, authorMemories, term),
      });
    }
    case "list_chapters": {
      const from =
        args.fromChapter === undefined
          ? Math.max(0, chapters.length - 40)
          : index(args.fromChapter);
      return JSON.stringify({
        总章数: chapters.length,
        分卷: materialVolumes(owner),
        目录: chapters.slice(from, from + 40).map((_, i) => entry(from + i)),
      });
    }
    case "read_chapter": {
      const i = byId(args.chapterId);
      if (
        args.purpose !== undefined &&
        !["review", "context", "example", "revision"].includes(
          args.purpose as string,
        )
      )
        throw Error("未知用途");
      const limit = args.purpose === "revision" ? chapterDraftLimit : 6000;
      return JSON.stringify({
        ...entry(i),
        baseVersion: version,
        正文: clip(chapters[i].body, limit),
        已截取: chapters[i].body.length > limit,
      });
    }
    case "confirm_materials":
      throw Error("作品资料须由作者确认");
    case "prepare_writing": {
      const book = { id: String(owner.localBookId), title: owner.name };
      if (args.target === "materials")
        return JSON.stringify({ ready: true, book });
      if (args.target === "chapter") {
        const chapter = JSON.parse(
          executeBookTool(
            owner,
            cards,
            {
              id: call.id,
              name: "read_chapter",
              args: { chapterId: args.chapterId, purpose: "revision" },
            },
            version,
            thread,
          ),
        );
        return JSON.stringify({ ready: true, book, chapter });
      }
      if (
        args.target === "batch" &&
        args.volumeId !== undefined &&
        args.volumeId !== String(volumes.length)
      )
        throw Error("连写只支持末卷，请重新选择");
      const refs = executeBookTool(owner, cards, {
        id: call.id,
        name: "read_references",
        args: {},
      });
      return JSON.stringify(
        prepareChapter(owner, JSON.parse(refs), args.volumeId),
      );
    }
    case "list_drafts":
    case "read_platform_state":
    case "save_skill_draft":
    case "make_cover":
    case "control_session":
    case "plan_chapters":
    case "save_outline_draft":
    case "save_creation_draft":
    case "save_new_chapter_draft":
    case "run_batch":
    case "write_prose":
    case "save_draft":
      throw Error("需先核对改稿授权");
    case "search_chapters": {
      const { terms = [], chapterNos, chapterId, volumeId } = args;
      if (
        !Array.isArray(terms) ||
        (!terms.length && !chapterNos) ||
        terms.length > 8 ||
        terms.some((t) => typeof t !== "string" || !t.trim() || t.length > 60)
      )
        throw Error("请输入检索词");
      if (
        chapterNos !== undefined &&
        (!Array.isArray(chapterNos) ||
          !chapterNos.length ||
          chapterNos.length > 8)
      )
        throw Error("章号列表无效");
      const scope = chapterNos ? chapterNos.map(index) : null;
      if (chapterId !== undefined && volumeId !== undefined)
        throw Error("检索时只选章节或分卷");
      const volume =
        volumeId === undefined ? undefined : volumes[Number(volumeId) - 1];
      if (volumeId !== undefined && !volume) throw Error("分卷不存在");
      const end =
        volume !== undefined
          ? chapters.findLastIndex(
              (c) => volumes.indexOf(c.volume) < Number(volumeId),
            ) + 1
          : chapterId === undefined
            ? chapters.length
            : byId(chapterId);
      const hits = [];
      for (let i = end - 1; i >= 0 && hits.length < 8; i--) {
        if (scope && !scope.includes(i)) continue;
        const body = chapters[i].body;
        const matches = !terms.length
          ? [0]
          : terms.map((t) => body.indexOf(t)).filter((n) => n >= 0);
        if (!matches.length) continue;
        const at = Math.min(...matches);
        hits.push({
          ...entry(i),
          位置: at + 1,
          原文: clip(
            body.slice(Math.max(0, at - 70)).replace(/^[\uDC00-\uDFFF]/, ""),
            220,
          ),
        });
      }
      return JSON.stringify({ 出处: hits });
    }
    case "read_references":
      return materialReferences(owner, cards, args);
  }
}
