import { coverFields } from "./coverBrief.ts";
import { styleExampleFields } from "./styleExamples.ts";
import { briefFields } from "./proseBrief.ts";
import { chapterPlanFields } from "./chapterPlans.ts";
import { rankingNames, rankingTools, isRanking } from "./rankingTools.ts";
import { materialFields, referenceFields } from "./materialContract.ts";
import { searchFields, readFields } from "./resourceTools.ts";
import { skillFields } from "./skillTools.ts";
import { breakdownFields, reparseFields } from "./readBreakdown.ts";
import {
  breakdownRunFields,
  distillationFields,
  taskControlFields,
} from "./researchTask.ts";
import { scriptFields } from "./skillScript.ts";
import { memoryId } from "./agentMemory.ts";
import { authorFields } from "./agentQuestions.ts";

export const toolNames = {
  ...rankingNames,
  make_cover: "生成封面",
  read: "读取技能文件",
  read_breakdown: "读取拆书资料",
  run_breakdown: "执行指定章节拆书",
  run_distillation: "蒸馏文风",
  reparse_book_attachment: "重新识别附件目录",
  control_task: "控制会话任务",
  run_skill_script: "运行技能脚本",
  read_style_examples: "取文风样本",
  save_skill_draft: "提交技能候选",
  list_drafts: "候选状态",
  read_platform_state: "会话进展",
  plan_chapters: "写章纲",
  control_session: "暂停或结束当前阶段",
  confirm_materials: "确认保存作品资料",
  save_outline_draft: "大纲修改候选",
  ask_author: "询问作者",
  read_book: "作品信息",
  list_books: "查看作品列表",
  save_creation_draft: "提交作品或资料候选",
  list_chapters: "章节目录",
  read_chapter: "读取章节",
  search_chapters: "检索原文",
  search_writing_resources: "查找写作资源",
  read_writing_resource: "读取写作资源",
  read_references: "读取资料",
  prepare_writing: "准备写作",
  save_new_chapter_draft: "提交新章候选",
  read_memory: "读取记忆",
  remember_memory: "记住偏好或事实",
  forget_memory: "忘记一条记忆",
  write_prose: "生成改稿候选",
  save_draft: "提交改稿候选",
  run_batch: "预览连写计划",
} as const;
type Name = keyof typeof toolNames;
type Args = Record<string, unknown>;
// Both transports must accept the same bounded set of tool payloads.
// The JSON envelope can be larger than the actual validated prose.
export function toolArgumentLimit(name: unknown) {
  if (name === "run_skill_script") return 800000;
  if (name === "run_breakdown" || name === "run_distillation") return 128000;
  if (name === "make_cover") return 22000;
  if (name === "read_style_examples") return 24000;
  if (name === "confirm_materials") return 16000;
  if (name === "plan_chapters") return 350000;
  if (isRanking(name)) return 128000;
  if (name === "save_creation_draft" || name === "save_outline_draft")
    return 600000;
  if (name === "search_writing_resources" || name === "read_writing_resource")
    return 24000;
  if (name === "save_new_chapter_draft") return 600000;
  if (name === "save_draft" || name === "save_skill_draft") return 800000;
  if (name === "write_prose") return 320000;
  if (name === "run_batch") return 26000;
  return 4096;
}
const positive = { type: "integer", minimum: 1 };
export const draftTarget = {
  draftId: {
    type: "string",
    pattern: "^draft-[0-9]+-[0-9]+-(new|[0-9]+)$",
    maxLength: 90,
  },
  revision: { type: "integer", minimum: 0 },
};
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
const outlineFields = {
  outlineId: { type: "string", minLength: 1, maxLength: 200 },
  title: { type: "string", minLength: 1, maxLength: 120 },
  content: { type: "string", minLength: 1, maxLength: 150000 },
};
export const bookTools = [
  ...rankingTools,
  spec(
    "make_cover",
    "先读取作品信息，为当前作品拟定封面简报。prompt 描述画面，不含书名文字。经作者核对生成，采用后写入作品。",
    coverFields,
    ["summary", "prompt"],
  ),
  spec(
    "read_style_examples",
    "读文风技能的样本库。query 只查摘要，sampleId 和 version 读取选中样本。includeGuidance=false 只取原文，scene 或 kinds 按场景取样。",
    styleExampleFields,
    ["skill"],
  ),
  spec(
    "read_breakdown",
    "用 projectId 查已导入的拆书项目（本轮引用 kind=breakdown 的 id 转成字符串），或用本会话的 attachmentId 查附件目录。按 chapterNo 读取已有分析和 indexed 章节的 indexCard，明确需要原文时才用 includeSource=true。传 taskId 查任务进展。",
    breakdownFields,
  ),
  spec(
    "reparse_book_attachment",
    "作者明确要求修正分章时，按自动、数字或 Markdown 标题重新识别当前会话的附件目录。不会自动拆书。",
    reparseFields,
    ["attachmentId", "headingStyle"],
  ),
  spec(
    "run_breakdown",
    "先用 read_breakdown 按 projectId 或 attachmentId 读目录。明确作者范围后选择 scope=all、fromChapter/toChapter 或 chapterIds。仅明确重拆才传 reanalyze。启动后按 taskId 查询。",
    breakdownRunFields,
  ),
  spec(
    "run_distillation",
    "先用 read_breakdown 按 projectId 或 attachmentId 读目录。指定全书、区间或章号，按作者确认的范围提炼写法和样本。calibration 默认留末两章校准，不足十章不留。完成后再使用技能。",
    distillationFields,
  ),
  spec(
    "control_task",
    "按本会话 taskId 暂停、继续或取消批量写作、拆书和文风蒸馏。封面仅支持取消。沿用原范围与模型。",
    taskControlFields,
    ["taskId", "action"],
  ),
  spec(
    "run_skill_script",
    "请求运行已选技能的 scripts 目录中独立的 JavaScript 计算脚本。传技能名、脚本名、参数和用途。每次由作者核对，不能调用 Node 模块、网络和文件。",
    scriptFields,
    ["skill", "script"],
  ),
  spec(
    "read",
    "只读当前选中技能的 SKILL.md 和所附的相对路径文件，禁止读取本机目录。",
    { path: { type: "string", minLength: 1, maxLength: 272 } },
    ["path"],
  ),
  spec(
    "save_skill_draft",
    "提交作者技能候选。修改前先用 read 读 SKILL.md，replaceId 填原技能名。files 可带 references/、assets/、scripts/ 文件。脚本不会自动执行。",
    skillFields,
    ["name", "description", "instructions"],
  ),
  spec("list_drafts", "查看当前作品对话的候选状态、编号和版本。"),
  spec("read_platform_state", "查看会话进展及候选状态。"),
  spec(
    "control_session",
    "仅当作者明确要求暂停或结束当前工作时调用。暂停保留继续位置，结束后不再请求模型。角色的行为不是控制指令。",
    { action: { type: "string", enum: ["pause", "end"] } },
    ["action"],
  ),
  spec(
    "confirm_materials",
    "预览本会话的待采用资料，由作者核对后确认。draftIds 可指定待采用清单。新书单独确认。",
    {
      draftIds: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: { type: "string", minLength: 1, maxLength: 120 },
      },
    },
  ),
  spec(
    "plan_chapters",
    "先读目录，按指定卷写入 1 到 20 章章纲。填入卷末无正文且无章纲的空白章，再追加。写标题、冲突和结果、章末停笔处，可传拍子和人物表中的出场人物。",
    chapterPlanFields,
    ["volumeId", "chapters"],
  ),
  spec(
    "save_outline_draft",
    "先读资料取得 outlineId，只修改现有大纲正文节点。",
    outlineFields,
    Object.keys(outlineFields),
  ),
  spec(
    "list_books",
    "仅在作者需要时列出本机书库的作品名称与编号，不含回收站、正文或设定。",
  ),
  spec(
    "save_creation_draft",
    "提交作品或资料候选。entity 为 book 时只需书名 title。修改资料要先读取并传入 targetId，关联对象须从本轮读取的资料选择。",
    materialFields,
    ["entity", "fields"],
  ),
  spec(
    "ask_author",
    "关键创作方向尚需作者决定时，每次只问一个问题。可给 2–4 个建议，也可省略。multiple 允许多选，始终接受文字。只收集回答用 pause，否则用 continue。选择不能代替正式采用或执行权限。",
    authorFields,
    ["question", "afterAnswer"],
  ),
  spec(
    "run_batch",
    "作者要求连写时，先用 list_chapters 定位末卷，再按顺序提供每章一个目标供审核。最多二十章。仅生成计划，不能直接写入正文。",
    {
      scope: { type: "string", maxLength: 200 },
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
  spec(
    "read_book",
    "只读当前作品。info 为作品信息，chapters 为目录（可传 fromChapter），references 为在用资料，drafts 为当前会话候选状态、draftId 和 revision，不含正文，state 为会话进展与本会话任务编号，可按 taskId 调用 control_task。",
    {
      ...referenceFields,
      view: {
        type: "string",
        enum: ["info", "chapters", "references", "drafts", "state"],
        default: "info",
      },
      fromChapter: positive,
    },
  ),
  spec(
    "list_chapters",
    "列出分卷及 volumeId，含空卷。按目录顺序列出最多四十章，默认显示最近四十章",
    {
      fromChapter: positive,
    },
  ),
  spec(
    "read_chapter",
    "通过目录中的 chapterId 读取一章。本轮引用 kind=chapter 的 id 转成字符串即 chapterId。改稿必须用 purpose=revision，最多读取十五万字符，已截取的章节不能提交改稿。其他用途最多六千字符。",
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
      volumeId: { type: "string", pattern: "^[1-9][0-9]*$" },
    },
  ),
  spec(
    "search_writing_resources",
    "按创作问题查找已启用的写作资源，返回最多五条摘要。核对适用范围后选择需要的版本。",
    searchFields,
    ["query"],
  ),
  spec(
    "read_writing_resource",
    "action=search 按 query 检索写作资源。action=read 按资源编号 id 和版本 version 读取参考片段，段号从 1 开始。可用 nextParagraph 和 nextCharacterOffset 续读。",
    {
      ...readFields,
      ...searchFields,
      action: { type: "string", enum: ["search", "read"], default: "read" },
    },
  ),
  spec(
    "read_references",
    "读取本书审核过的在用资料卡，不含提示词及废稿。可按 entity 分类，按 offset 翻页。",
    referenceFields,
  ),
  spec(
    "read_memory",
    "读取作者偏好、当前作品事实及本书手填记忆和故事状态。items 含编号与修订，omitted 大于零时按关键词缩小范围。",
    { query: { type: "string", maxLength: 120 } },
  ),
  spec(
    "remember_memory",
    "作者要求记住或更正时提交确认。author 为跨作品偏好，book 为本书事实。更新前先用 read_memory 读取 id，新建省略 id。人物知情更正请记录作者原话，并用 afterChapterId 指明从哪章之后生效。",
    {
      id: memoryId,
      scope: { type: "string", enum: ["author", "book"] },
      content: { type: "string", minLength: 1, maxLength: 1200 },
      afterChapterId: { type: "string", pattern: "^[1-9][0-9]*$" },
    },
    ["scope", "content"],
  ),
  spec(
    "forget_memory",
    "作者要求忘记时，先用 read_memory 读取编号，再提交删除确认。取消不改变记忆。",
    { id: memoryId },
    ["id"],
  ),
  spec(
    "prepare_writing",
    "写作前检查作品资料和衔接。target 可选 new_chapter 新章、chapter 已有章节（带 chapterId）、materials 资料、batch 末卷连写。写新章传目录中的 volumeId。只有 ready 为 true 后才继续写作。",
    {
      target: {
        type: "string",
        enum: ["new_chapter", "chapter", "materials", "batch"],
      },
      chapterId: { type: "string", pattern: "^[1-9][0-9]*$" },
      volumeId: { type: "string", pattern: "^[1-9][0-9]*$" },
    },
  ),
  spec(
    "save_new_chapter_draft",
    "只可逐字提交本轮作者亲自提供的完整定稿，模型生成请调用 write_prose。新建时先 prepare_writing 并传 title，作者采用后填入所选卷的空白末章或追加卷末。修改未采用候选时只传 draftId、revision 和 content，标题不变。",
    {
      ...draftTarget,
      volumeId: { type: "string", pattern: "^[1-9][0-9]*$" },
      title: { type: "string", minLength: 1, maxLength: 120 },
      content: { type: "string", minLength: 1, maxLength: 150000 },
    },
    ["content"],
  ),
  spec(
    "write_prose",
    "生成单章候选。改写本章需按 revision 完整读章，传 chapterId。原章和候选都可用 selection 逐字引用要改的片段。遇到重复内容，由作者在本机选择位置。写新章需先 prepare_writing 就绪，传 volumeId、title 和可选 plan。修改未采用的候选传 draftId 和 revision，可附 selection，标题不变。独立短篇用 standalone=short_story，粘贴改稿用 standalone=text 和逐字引用的 original。上述目标互斥。plan 可包含 summary 和 beats。quotes 仅可逐字引用作者要求。不要在参数中写正文。",
    {
      ...draftTarget,
      mode: { type: "string", enum: ["revise"] },
      volumeId: { type: "string", pattern: "^[1-9][0-9]*$" },
      ...briefFields,
      chapterId: { type: "string" },
      baseVersion: { type: "integer", minimum: 0 },
      title: { type: "string", minLength: 1, maxLength: 120 },
      quotes: {
        type: "array",
        items: { type: "string", minLength: 1, maxLength: 500 },
        maxItems: 6,
      },
    },
  ),
  spec(
    "save_draft",
    "只提交候选，不能自动采用。kind=chapter（默认）仅原样提交本轮作者亲自提供的完整定稿。新建需先按 revision 读取章节，传 chapterId、baseVersion、title、content。更改未采用候选只传 draftId、revision 和 content。模型改写改用 write_prose。新章用 kind=new_chapter，先 prepare_writing，再逐字提交 title、volumeId 和 content。修改大纲用 kind=outline，传 outlineId、title 和 content。作品和资料用 kind=entity，传 entity、fields 和可选 targetId、reason。创建技能时 kind=skill，填写 name、description、instructions。可附 files，修改现有作者技能时先读 SKILL.md 再传 replaceId。",
    {
      ...draftTarget,
      ...materialFields,
      draftId: {
        type: "string",
        pattern: "^draft-[0-9]+-[0-9]+-(book|material|new|[0-9]+)$",
        maxLength: 120,
      },
      volumeId: { type: "string", pattern: "^[1-9][0-9]*$" },
      outlineId: outlineFields.outlineId,
      kind: {
        type: "string",
        enum: ["chapter", "new_chapter", "outline", "entity", "skill"],
        default: "chapter",
      },
      ...skillFields,
      chapterId: { type: "string" },
      baseVersion: { type: "integer", minimum: 0 },
      title: { type: "string", minLength: 1, maxLength: 120 },
      content: outlineFields.content,
    },
  ),
];
export type ToolCall = {
  // Local author decision. Never accepted as a model argument.
  position?: { occurrence: number; version: number };
  id: string;
  name: Name;
  args: Args;
  wire?: { name: Name; args: Args };
};
export type ToolStep = { call: ToolCall; result: string };
type Usage = { inputTokens: number; outputTokens: number };
export type ToolReply = Usage & ({ call: ToolCall } | { answer: string });
