import { chapterDraftLimit } from "./revisionFormat.ts";
import { coverBrief } from "./coverBrief.ts";
import { bookTools, draftTarget, type ToolCall } from "./toolCatalog.ts";
import { validateStyleExample } from "./styleExamples.ts";
import { validateBrief } from "./proseBrief.ts";
import { chapterPlans } from "./chapterPlans.ts";
import { isRanking, validateRanking } from "./rankingTools.ts";
import {
  parseMaterial,
  validateEntityRevision,
  validateReferenceArgs,
} from "./materialContract.ts";
import { parseCreationDraft } from "./creationDraft.ts";
import { validateRead, validateQuery, readFields } from "./resourceTools.ts";
import { parseSkillProposal, validSkillPath } from "./skillTools.ts";
import { validateBreakdown, validateReparse } from "./readBreakdown.ts";
import { validateResearch } from "./researchTask.ts";
import { scriptRequest } from "./skillScript.ts";
import { checkNewChapter } from "./newChapter.ts";
import { validChapterTitle } from "./agentTurns.ts";
import { memoryArguments } from "./agentMemory.ts";
import { authorPrompt } from "./agentQuestions.ts";
type Name = ToolCall["name"];
type Args = ToolCall["args"];
// Keep the provider's public name and arguments only for transcript replay.
// Internal operations receive the validated fields of the selected member.
export function parseCall(id: unknown, name: unknown, args: unknown): ToolCall {
  const schema = bookTools.find((t) => t.function.name === name)?.function
    .parameters;
  if (
    !schema ||
    typeof id !== "string" ||
    !/^[\w.-]{1,128}$/.test(id) ||
    !args ||
    typeof args !== "object" ||
    Array.isArray(args)
  )
    throw Error("未知工具");
  const data = args as Args;
  if (
    Object.keys(data).some((k) => !Object.hasOwn(schema.properties, k)) ||
    schema.required.some((k) => !Object.hasOwn(data, k))
  )
    throw Error("工具参数异常");
  if (
    name === "run_breakdown" ||
    name === "run_distillation" ||
    name === "control_task"
  ) {
    validateResearch(name, data);
    return { id, name, args: data };
  }
  if (name === "run_skill_script" || name === "reparse_book_attachment") {
    if (name === "run_skill_script") scriptRequest(data);
    else validateReparse(data);
    return { id, name, args: data };
  }
  if (name === "make_cover") coverBrief(data);
  if (
    name === "run_batch" &&
    data.scope !== undefined &&
    (typeof data.scope !== "string" ||
      data.scope.length > 200 ||
      data.scope.includes("\0"))
  )
    throw Error("连写范围无效");
  if (
    name === "control_session" &&
    data.action !== "pause" &&
    data.action !== "end"
  )
    throw Error("不支持的会话操作");
  if (name === "confirm_materials") {
    const ids = data.draftIds;
    if (
      ids !== undefined &&
      (!Array.isArray(ids) ||
        !ids.length ||
        ids.length > 100 ||
        new Set(ids).size !== ids.length ||
        ids.some(
          (id) => typeof id !== "string" || !id.trim() || id.length > 120,
        ))
    )
      throw Error("请提供有效的候选编号列表");
  }
  if (name === "plan_chapters") chapterPlans(data);
  if (name === "read_style_examples") {
    validateStyleExample(data);
    return { id, name, args: data };
  }
  if (name === "read_breakdown") {
    validateBreakdown(data);
    return { id, name, args: data };
  }
  if (name === "read" && !validSkillPath(data.path))
    throw Error("请指定技能目录中的相对路径");
  if (name === "list_drafts" || name === "read_platform_state")
    return {
      ...parseCall(id, "read_book", {
        view: name === "list_drafts" ? "drafts" : "state",
      }),
      wire: { name, args: data },
    };
  if (name === "save_skill_draft")
    return {
      ...parseCall(id, "save_draft", { kind: "skill", ...data }),
      wire: { name, args: data },
    };
  if (isRanking(name)) {
    validateRanking(name, data);
    return { id, name, args: data };
  }
  if (name === "read_references") validateReferenceArgs(data);
  if (name === "read_book") {
    const { view, ...rest } = data;
    if (view === undefined && Object.keys(rest).length) {
      const inferred = Object.hasOwn(rest, "fromChapter")
        ? "chapters"
        : "references";
      return {
        ...parseCall(id, name, { ...rest, view: inferred }),
        wire: { name, args: data },
      };
    }
    if (view === "references") validateReferenceArgs(rest);
    else if (
      Object.keys(rest).some(
        (k) => view !== "chapters" || k !== "fromChapter",
      ) ||
      (view !== undefined &&
        !["info", "chapters", "drafts", "state"].includes(view as string))
    )
      throw Error("作品查询范围无效");
  }
  if (name === "read_writing_resource") {
    const {
      action = Object.hasOwn(data, "query") ? "search" : "read",
      ...rest
    } = data;
    if (action === "search")
      return {
        ...parseCall(id, "search_writing_resources", rest),
        wire: { name, args: data },
      };
    if (
      action !== "read" ||
      Object.keys(rest).some((k) => !Object.hasOwn(readFields, k))
    )
      throw Error("写作资源操作无效");
    if (Object.hasOwn(data, "action"))
      return { ...parseCall(id, name, rest), wire: { name, args: data } };
  }
  if (name === "save_draft") {
    const { kind, ...rest } = data;
    const selected =
      kind ??
      (Object.hasOwn(rest, "entity")
        ? "entity"
        : Object.hasOwn(rest, "outlineId")
          ? "outline"
          : Object.hasOwn(rest, "volumeId")
            ? "new_chapter"
            : Object.hasOwn(rest, "instructions")
              ? "skill"
              : "chapter");
    if (
      selected === "entity" ||
      selected === "new_chapter" ||
      selected === "outline"
    ) {
      const op =
        selected === "entity"
          ? "save_creation_draft"
          : selected === "new_chapter"
            ? "save_new_chapter_draft"
            : "save_outline_draft";
      return { ...parseCall(id, op, rest), wire: { name, args: data } };
    }
    if (selected === "skill" && kind === undefined)
      return {
        ...parseCall(id, name, { kind: selected, ...rest }),
        wire: { name, args: data },
      };
  }
  if (name === "save_outline_draft") {
    if (
      typeof data.outlineId !== "string" ||
      !data.outlineId.trim() ||
      data.outlineId.length > 200 ||
      !validChapterTitle(data.title) ||
      typeof data.content !== "string" ||
      !data.content.trim() ||
      data.content.length > 150000
    )
      throw Error("大纲候选参数无效");
  }
  if (name === "save_creation_draft") {
    if (
      Object.hasOwn(data, "draftId") ||
      Object.hasOwn(data, "draftRevision")
    ) {
      validateEntityRevision(data);
      return { id, name, args: data };
    }
    if (data.entity === "book") parseCreationDraft(data);
    else parseMaterial(data);
  }
  if (name === "search_writing_resources") validateQuery(data);
  if (name === "read_writing_resource") validateRead(data);
  if (name === "ask_author") authorPrompt(data);
  if (name === "write_prose") validateBrief(data);
  if (Object.hasOwn(data, "draftId")) {
    const generated = name === "write_prose";
    const fields = generated
      ? ["draftId", "revision", "title", "quotes", "mode", "selection"]
      : ["draftId", "revision", "title", "content", "kind"];
    if (
      typeof data.draftId !== "string" ||
      data.draftId.length > 90 ||
      !new RegExp(draftTarget.draftId.pattern).test(data.draftId) ||
      Object.keys(data).some((k) => !fields.includes(k)) ||
      (data.revision !== undefined &&
        (!Number.isSafeInteger(data.revision) || Number(data.revision) < 0)) ||
      (data.mode !== undefined && data.mode !== "revise") ||
      (data.kind !== undefined && data.kind !== "chapter") ||
      (data.title !== undefined && !validChapterTitle(data.title)) ||
      (!generated &&
        (typeof data.content !== "string" ||
          !data.content.trim() ||
          data.content.length > chapterDraftLimit))
    )
      throw Error("待修改候选参数异常");
    return { id, name: name as Name, args: data };
  }
  if (Object.hasOwn(data, "revision") || Object.hasOwn(data, "mode"))
    throw Error("缺少候选编号");
  if (
    data.volumeId !== undefined &&
    (typeof data.volumeId !== "string" || !/^[1-9]\d*$/.test(data.volumeId))
  )
    throw Error("卷号异常");
  if (
    name === "prepare_writing" &&
    ((data.target !== undefined &&
      !["new_chapter", "chapter", "materials", "batch"].includes(
        data.target as string,
      )) ||
      (data.target === "chapter"
        ? typeof data.chapterId !== "string" ||
          !/^[1-9]\d*$/.test(data.chapterId) ||
          data.volumeId !== undefined
        : data.chapterId !== undefined) ||
      (data.target === "materials" && data.volumeId !== undefined))
  )
    throw Error("写作目标准备异常");
  if (name === "save_new_chapter_draft")
    checkNewChapter(data.title, data.content);
  if (name === "remember_memory" || name === "forget_memory")
    memoryArguments(data, name === "forget_memory");
  if (name === "save_draft") {
    const { kind = "chapter", ...rest } = data;
    if (kind === "skill") {
      parseSkillProposal(rest);
      return { id, name, args: data };
    }
    const expected = ["chapterId", "baseVersion", "title", "content"];
    if (
      kind !== "chapter" ||
      Object.keys(rest).length !== expected.length ||
      !expected.every((key) => Object.hasOwn(rest, key))
    )
      throw Error("候选类型或字段异常");
  }
  return { id, name: name as Name, args: data };
}
