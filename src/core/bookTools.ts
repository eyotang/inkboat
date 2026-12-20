import type { book } from "./library.ts";
import { describe } from "./character.ts";
import type { Card } from "./cards.ts";

type Book = ReturnType<typeof book>;
export const toolNames = {
  read_book: "作品信息",
  list_chapters: "章节目录",
  read_chapter: "读取章节",
  search_chapters: "检索原文",
  read_references: "读取资料",
  read_memory: "读取记忆",
  write_prose: "生成改稿候选",
  save_draft: "提交改稿候选",
  run_batch: "预览连写计划",
} as const;
type Name = keyof typeof toolNames;
type Args = Record<string, unknown>;
const positive = { type: "integer", minimum: 1 };
function spec(
  name: Name,
  description: string,
  properties: Args = {},
  required: string[] = [],
) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
    },
  };
}
export const bookTools = [
  spec(
    "run_batch",
    "作者要求连写时，先用 list_chapters 定位末卷，再按顺序提供每章一个目标供审核。最多二十章。仅生成计划，不能直接写入正文。",
    {
      steps: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: {
          type: "object",
          properties: {
            goal: { type: "string", minLength: 1, maxLength: 200 },
          },
          required: ["goal"],
          additionalProperties: false,
        },
      },
    },
    ["steps"],
  ),
  spec("read_book", "读取当前作品的书名、设定和总章数"),
  spec("list_chapters", "按目录顺序列出最多四十章，默认显示最近四十章", {
    fromChapter: positive,
  }),
  spec(
    "read_chapter",
    "通过目录中的 chapterId 读取一章，最多六千字符。用户要求改稿时 purpose 必须选 revision",
    {
      chapterId: { type: "string", pattern: "^[1-9][0-9]*$" },
      purpose: {
        type: "string",
        enum: ["review", "context", "example", "revision"],
      },
    },
    ["chapterId"],
  ),
  spec(
    "search_chapters",
    "按原文词语查出处，可限定章号或只查指定章节之前的内容，最多八处",
    {
      terms: {
        type: "array",
        items: { type: "string", minLength: 1, maxLength: 60 },
        minItems: 1,
        maxItems: 8,
      },
      chapterNos: { type: "array", items: positive, minItems: 1, maxItems: 8 },
      chapterId: { type: "string" },
    },
    ["terms"],
  ),
  spec("read_references", "读取本书审核过的在用资料卡，不含提示词及废稿"),
  spec("read_memory", "读取本书手填记忆与故事状态"),
  spec(
    "write_prose",
    "已按 revision 完整读章后，按返回的编号和版本申请改写本章。title 为候选说明，quotes 仅可逐字引用本轮作者要求。不要在参数中写正文。",
    {
      chapterId: { type: "string" },
      baseVersion: { type: "integer", minimum: 0 },
      title: { type: "string", minLength: 1, maxLength: 120 },
      quotes: {
        type: "array",
        items: { type: "string", minLength: 1, maxLength: 500 },
        maxItems: 6,
      },
    },
    ["chapterId", "baseVersion", "title"],
  ),
  spec(
    "save_draft",
    "仅原样提交本轮作者亲自提供的完整定稿，需先按 revision 读取章节，模型改写须改用 write_prose。",
    {
      chapterId: { type: "string" },
      baseVersion: { type: "integer", minimum: 0 },
      title: { type: "string", minLength: 1, maxLength: 120 },
      content: { type: "string", minLength: 1, maxLength: 12000 },
    },
    ["chapterId", "baseVersion", "title", "content"],
  ),
];
export type ToolCall = { id: string; name: Name; args: Args };
export type ToolStep = { call: ToolCall; result: string };
type Usage = { inputTokens: number; outputTokens: number };
export type ToolReply = Usage & ({ call: ToolCall } | { answer: string });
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
  return { id, name: name as Name, args: data };
}
function clip(text: string, max: number) {
  if (text.length <= max) return text;
  return text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") + "…";
}
export function executeBookTool(
  owner: Book,
  cards: Card[],
  call: ToolCall,
  version = 0,
): string {
  const { name, args } = parseCall(call.id, call.name, call.args);
  const chapters = owner.chapters;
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
      卷: clip(c.volume, 60),
      标题: clip(c.title, 100),
    };
  }
  switch (name) {
    case "read_book":
      return JSON.stringify({
        作品: clip(owner.name, 100),
        设定: clip(owner.notes, 4000),
        章数: chapters.length,
      });
    case "read_memory":
      return JSON.stringify({
        记忆: clip(owner.agentContext.记忆, 3000),
        故事状态: clip(owner.agentContext.故事状态, 3000),
      });
    case "list_chapters": {
      const from =
        args.fromChapter === undefined
          ? Math.max(0, chapters.length - 40)
          : index(args.fromChapter);
      return JSON.stringify({
        总章数: chapters.length,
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
      return JSON.stringify({
        ...entry(i),
        baseVersion: version,
        正文: clip(chapters[i].body, 6000),
        已截取: chapters[i].body.length > 6000,
      });
    }
    case "run_batch":
    case "write_prose":
    case "save_draft":
      throw Error("需先核对改稿授权");
    case "search_chapters": {
      const { terms, chapterNos, chapterId } = args;
      if (
        !Array.isArray(terms) ||
        !terms.length ||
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
      const end = chapterId === undefined ? chapters.length : byId(chapterId);
      const hits = [];
      for (let i = end - 1; i >= 0 && hits.length < 8; i--) {
        if (scope && !scope.includes(i)) continue;
        const body = chapters[i].body;
        const matches = terms.map((t) => body.indexOf(t)).filter((n) => n >= 0);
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
    case "read_references": {
      const active = cards.filter(
        (c) => owner.cards.includes(c) && !c.removed && c.kind !== "提示词",
      );
      return JSON.stringify({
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
    }
  }
}
