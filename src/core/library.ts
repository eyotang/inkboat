import { validateCatalogue, type BookRecord } from "./bookSearch.ts";
import { validateReview, type MemoryReview } from "./memoryReview.ts";
import {sameJson} from "./sameJson.ts";
export {sameJson} from "./sameJson.ts";
import {chapterDraftLimit,validRevisionRange} from "./revisionFormat.ts";
import { validLineRatio } from "./paperLayout.ts";
import {recordWords,validateTextStats,validateImportedStats,type TextStats,type ImportedStats} from "./net.ts";
import {chapterCounts,type WordCountMode} from "./wordCount.ts";
import {validateMiaobi,type MiaobiSession} from "./miaobi.ts";
import {validateArtist,type ArtistImage} from "./artist.ts";
import { captureDue, validateChapterVersions, versionWords, type ChapterVersions } from "./chapterVersions.ts";
import { validBaseline, type Baseline } from "./typewriter.ts";
import {writingTools, panelWidth, previewWidth, type WritingTool} from "./writingPanels.ts";
import { validTurn } from "./agentTurns.ts";
import { validateMaterials } from "./materialContract.ts";
import { validateGroupLinks, type GroupLink } from "./bookGroups.ts";
import { validateThreadGroups, type ThreadGroup } from "./threadGroups.ts";
import { validateLedgerBook, validateLedgerChapter, type LedgerBook, type LedgerChapter } from "./storyLedger.ts";
import {validUsage} from "./resourceTools.ts";
import { validatePiNodes } from "./piHistory.ts";
import { validateAgentControls, type AgentControl } from "./agentControl.ts";
import { taskIdPattern } from "./agentTasks.ts";
import { validateAgentCovers, type AgentCoverTask } from "./agentCoverTask.ts";
import { validateAgentBatches, type AgentBatch } from "./agentBatch.ts";
import { validateResearchTasks, type ResearchTask } from "./researchTask.ts";
import { validateMemories, validateMemoryKey, type AgentMemory } from "./agentMemory.ts";
import { validateProfile, type BookProfile } from "./bookProfile.ts";
import { restoreWritingTags } from "./writingTags.ts";
import { validateWorkflow, type WorkflowTask } from "./workflowTask.ts";
import { recycledChapters, validateRecycle, type Recycled, type VolumeAlias } from "./recycle.ts";
import { skins, validSkin, validInk, type Skin, type PaperTone } from "./skin.ts";
import { blockText, mergeRuns, continuedStyle, patchNested, sliceRuns } from "./textBlocks.ts";
import { validatePromptEdits, type PromptEdits } from "./prompts/catalog.ts";
import {verifyNotes,chapterFields,bookFields,type Notes} from "./journal.ts";
import {validateSkills,type Skill} from "./skills.ts";

import {validatePlans,type Plan} from "./plans.ts";
import {identify} from "./bookIds.ts";
import {homeItems,type Feature} from "./palette.ts";
import {validFolder, externalFolder} from "./folders.ts";
import {supportedVoice,validRate} from "./reading.ts";
import {type Step,validateSteps,goalText,type ProsePlan,type ChapterPlan,validateChapterPlan} from "./queue.ts";
import {verifyPaceCard,type PaceCard,isStudyHash,type StudyWork,validateStudyWork, type StudyProject,verifyStudyProject,projectId} from "./studyCheckpoint.ts";
import { type Card, syncTags,validateCards } from "./cards.ts";
import { type Stories, validateStories } from "./stories.ts";
import type { DocumentNode } from "./textBlocks.ts";
export type { DocumentNode } from "./textBlocks.ts";
type Format = null | { body: string; doc: DocumentNode };
export const chapter = (n: number) => ({
  ...({} as ChapterVersions),
  ...({} as {workflowId?:string;workflowIncomplete?:boolean}),
  ...({} as {prosePlan?:ChapterPlan,created?:number}),
  ...({} as LedgerChapter),
  ...({} as {memoryKey?:string}),
  ...({} as {storyKey?:string; snapshotId?:number}),
  ...({} as { edited?: number }),
  ...({} as {agentKey?:number}),
  ...({} as {studyId?:number;studyChapterId?:number;studyIndexKey?:string;agentPace?:PaceCard;studyNotes?:Notes;pace?:number;studyWork?:StudyWork}),
  ...({} as {listened?:boolean}),
  listen:0,
  bookmark:-1,
  step:null as Step|null,
  volume: "第一卷",
  formatted: null as Format,
  rich: null as DocumentNode | null,
  formats: [] as Format[],
  ...({} as {textStats?:TextStats}),
  days: {} as Record<string, number>,
  aiDays: {} as Record<string, number>,
  ...({} as { deductions?: Record<string, number> }),
  keyDays: {} as Record<string, number>,
  pasteDays: {} as Record<string, number>,
  saved: 0,
  title: "第" + n + "章",
  body: "",
  history: [] as string[],
});
export const book = (n: number) => ({
  ...({} as { dismissedHighlights?: string[] }),
  ...({} as {miaobi?:MiaobiSession[]}),
  ...({} as {importedStats?:ImportedStats}),
  ...({} as {artist?:ArtistImage[]}),
  ...({} as {workflow?: WorkflowTask; workflowModel?:string}),
  ...({} as {materials?:import("./materialContract.ts").MaterialData}),
  ...({} as {prosePlan?:ProsePlan}),
  ...({} as LedgerBook),
  ...({} as {stories?:Stories}),
  ...({} as { sectionTrash?: Recycled<ReturnType<typeof chapter>>[]; volumeAliases?: VolumeAlias[] }),
  ...({} as { profile?: BookProfile }),
  ...({} as { studySource?: boolean; studyScan?:{pages:number;ocr:number;blank:number}; studyProject?:StudyProject }),
  ...({} as { resourceScopeId?:string }),
  ...({} as {
    attachmentScopes?: { thread: string; key: string }[];
    researchTasks?: ResearchTask[];
    agentControls?: AgentControl[];
    agentBatches?: AgentBatch[];
    agentCovers?: AgentCoverTask[];
  }),
  ...({} as { threadGroups?: ThreadGroup[] }),
  localBookId: 0,
  originalGroup: "",
  groupOverride: null as null | string,
  originalCover: "",
  coverOverride: null as null | string,
  archive: null as null | { source: string; batch: string; miaobiProjected?:true; artistProjected?:true; studyProjected?:true },
  name: "作品 " + n,
  notes: "",
  jot: "",
  ...({} as {studyNotes?:Notes}),
  skills: [] as Skill[],
  agentContext: {记忆:"",故事状态:"",技能指令:""},
  ...({} as {memories?:AgentMemory[]}),
  cards: [] as Card[],
  plans: [] as Plan[],
  runs: [] as import("./writing.ts").Run[],
  volumeNames: [] as string[],
  chapters: [chapter(1)],
  index: 0,
});
export const typingEffects = [
  { label: "挥毫泼墨", value: "splash" },
  { label: "墨纹涟漪", value: "ripple" },
  { label: "云烟缭绕", value: "mist" },
  { label: "真实烈焰", value: "fire" },
  { label: "文字鼓励", value: "cheer" },
  { label: "无特效", value: "none" },
] as const;
export type TypingEffect = typeof typingEffects[number]["value"];
export const defaults = {
  fontSize: 16,
  fontBold: false,
  fontColor: "",
  lineHeight: 29,
  fontLineHeight: 1.8,
  alignMode: "left" as "left"|"center"|"justify",
  contentWidth: 60,
  firstLineIndent: true,
  paragraphGap: true,
  theme: "system" as "system" | "light" | "dark",
  skin: skins[0] as Skin,
  ...({} as { skinFile?: string }),
  paperTone: "new" as PaperTone,
  tone: 1,
  spaces: false,
  wordCountMode: "all" as WordCountMode,
  desktopExtras: false,
  hiddenMenus: 0,
  hiddenHome: [] as Feature[],
  entityHighlightEnabled: true,
  quickPolish: true,
  archiveDir:"",
  phoneWidth:375,shape:"刘海屏",
  rightPanelWidth:384,rightPanel:"" as WritingTool|"",
  challenge:0,
  typewriter: 0 as Baseline,
  typingEffect: "ripple" as TypingEffect,
  voice:"Tingting",rate:180,
  rulerStyle:"none" as "none"|"solid"|"dashed",focusMode:false,
  scale:0,grid:false,pulse:false,paper:"",
  terms: "",
  quotedTerms: false,
  autoBackup: true,
  disabledTerms: [] as string[],
  termTypes: {} as Record<string,number>,
  minutes: 10,
  copies: 20,
  daily: 2000,
  modelDaily: 4000,
  otherDaily: 4000,
  monthly: 60000,
};
export const initial = () => ({
  ...({} as { starterId?: number }),
  ...({} as {bibliography?: BookRecord[]}),
  ...({} as {memoryReview?: MemoryReview}),
  ...({} as {authorMemories?:AgentMemory[]}),
  lastBookId:1,
  books: [{...book(1),localBookId:1}],
  ...({} as { groupLinks?:GroupLink[] }),
  groupNames:[] as string[],
  prompts:[] as Card[],
  inspirations:[] as Card[],
  promptEdits: {} as PromptEdits,
  trash: [] as { book: ReturnType<typeof book>; position: number; recycledAt?: number }[],
  index: 0,
  preferences: { ...defaults },
});
export type Library = ReturnType<typeof initial>;
// The editor always needs a current document. Only a marked, pristine slot can
// stand in for an empty shelf. A user's saved blank book is a real work.
export function emptyShelf(data: Library) {
  return data.starterId !== undefined &&
    data.books.length === 1 &&
    data.books[0].localBookId === data.starterId &&
    sameJson(data.books[0], { ...book(1), localBookId: data.starterId });
}
export function decode(raw: string | null | undefined, preferences?: Library["preferences"]): Library {
  if (raw == null && !preferences) return initial();
  const data: Library = raw == null ? initial() : JSON.parse(raw);
  if (preferences) data.preferences = { ...preferences };
  if (
    !Array.isArray(data.books) ||
    !Number.isInteger(data.index) ||
    !data.books[data.index]
  )
    throw Error("作品索引异常");
  data.promptEdits ??= {};
  validateCatalogue(data.bibliography);
  validateReview(data.memoryReview);
  validateMemories(data.authorMemories,"author");
  validatePromptEdits(data.promptEdits);
  if (data.inspirations === undefined) data.inspirations = [];
  validateCards(data.inspirations);
  if (data.inspirations.some(c => c.kind !== "灵感" || c.syncJot !== undefined ||
      c.node !== undefined || c.links !== undefined || c.materialId !== undefined))
    throw Error("全库灵感异常");
  syncTags(data.inspirations);
  data.prompts??=[];
  validateCards(data.prompts);
  if(data.prompts.some(c=>c.kind!=="提示词"||c.node!==undefined||c.links!==undefined))throw Error("全局提示词异常");
  data.groupNames??=[]
  if(!Array.isArray(data.groupNames)||data.groupNames.some(g=>typeof g!=="string"||!g.trim())||new Set(data.groupNames).size!==data.groupNames.length)throw Error("分组目录异常")
  validateGroupLinks(data.groupLinks,data.groupNames)
  // Libraries created before typing feedback had neither sound nor effects.
  data.preferences ??= { ...defaults, tone: 0, typingEffect: "none" };
  const prefs = data.preferences;
  prefs.fontSize ??= defaults.fontSize;
  prefs.fontBold ??= defaults.fontBold;
  prefs.fontColor ??= defaults.fontColor;
  prefs.lineHeight ??= defaults.lineHeight;
  if (prefs.fontLineHeight === undefined) prefs.fontLineHeight = 0;
  prefs.alignMode ??= "left";
  if(!["left","center","justify"].includes(prefs.alignMode)) throw Error("正文对齐方式异常");
  prefs.contentWidth ??= defaults.contentWidth;
  prefs.firstLineIndent ??= defaults.firstLineIndent;
  prefs.paragraphGap ??= defaults.paragraphGap;
  prefs.terms ??= "";
  prefs.quotedTerms ??= false;
  prefs.autoBackup ??= true;
  prefs.disabledTerms ??= [];
  prefs.termTypes ??= {};
  if (typeof prefs.autoBackup !== "boolean" || typeof prefs.quotedTerms !== "boolean" ||
      !Array.isArray(prefs.disabledTerms) || prefs.disabledTerms.some(word => typeof word !== "string") ||
      typeof prefs.termTypes !== "object" || Array.isArray(prefs.termTypes) ||
      Object.values(prefs.termTypes).some(n => !Number.isInteger(n) || n < 1 || n > 5))
    throw Error("备份或词库设置异常");
  prefs.modelDaily ??= defaults.modelDaily;
  prefs.otherDaily ??= defaults.otherDaily;
  prefs.theme ??= "system";
  prefs.skin ??= defaults.skin;
  if (prefs.skinFile !== undefined && (typeof prefs.skinFile !== "string" || !/^[a-f0-9]{64}$/.test(prefs.skinFile)))
    throw Error("背景文件编号异常");
  prefs.paperTone ??= defaults.paperTone;
  if (!validSkin(prefs.skin) || !["new", "yellow", "green"].includes(prefs.paperTone))
    throw Error("主题或皮肤异常");
  prefs.tone ??= 0;
  prefs.spaces ??= false;
  if(prefs.wordCountMode===undefined)prefs.wordCountMode="all";
  if(prefs.wordCountMode!=="all"&&prefs.wordCountMode!=="text")throw Error("字数统计口径异常");
  prefs.desktopExtras ??= false;
  if (typeof prefs.desktopExtras !== "boolean") throw Error("附加菜单设置异常");
  prefs.hiddenMenus ??= 0;
  prefs.hiddenHome ??= [];
  if (!Array.isArray(prefs.hiddenHome) || prefs.hiddenHome.some(v=>v!=="首页"&&!homeItems.includes(v)))
    throw Error("首页菜单设置异常");
  prefs.entityHighlightEnabled ??= true;
  if (typeof prefs.entityHighlightEnabled !== "boolean") throw Error("角色设定高亮偏好异常");
  prefs.quickPolish ??= false;
  prefs.archiveDir??="";
  if(prefs.archiveDir!==""&&!validFolder(prefs.archiveDir)&&!externalFolder(prefs.archiveDir))throw Error("备份目录异常")
  prefs.phoneWidth??=defaults.phoneWidth;prefs.shape??=defaults.shape;
  if(previewWidth(prefs.phoneWidth)!==prefs.phoneWidth||!["刘海屏","灵动岛","挖孔屏"].includes(prefs.shape))throw Error("预览设置异常")
  prefs.rightPanelWidth??=384;prefs.rightPanel??="";
  if(panelWidth(prefs.rightPanelWidth)!==prefs.rightPanelWidth||(prefs.rightPanel!==""&&!writingTools.includes(prefs.rightPanel)))throw Error("写作侧栏设置异常")
  prefs.typingEffect ??= "none";
  if (!typingEffects.some(option => option.value === prefs.typingEffect))
    throw Error("打字特效异常");
  prefs.typewriter ??= 0;
  if (!validBaseline(prefs.typewriter)) throw Error("打字机位置异常");
  prefs.challenge??=0;
  if(![0,10,20,60,300].includes(prefs.challenge))throw Error("挑战设置异常")
  prefs.voice??="Tingting";prefs.rate??=180;
  if(!supportedVoice(prefs.voice)||!validRate(prefs.rate))throw Error("朗读设置异常");
  prefs.scale??=0
  prefs.grid??=false
  prefs.rulerStyle??=prefs.grid?"solid":"none";
  prefs.focusMode??=false;
  if(!["none","solid","dashed"].includes(prefs.rulerStyle)||typeof prefs.focusMode!=="boolean")throw Error("网格线或专注模式异常");
  prefs.pulse??=false
  prefs.paper??=""
  if((![0,0.9,1,1.1].includes(prefs.scale)&&!Array.from({length:9},(_,i)=>(12+i)/14).includes(prefs.scale))||typeof prefs.grid!=="boolean"||typeof prefs.pulse!=="boolean"||typeof prefs.paper!=="string"||(prefs.paper&&(prefs.paper.length>2796240||!/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(prefs.paper))))throw Error("纸张设置异常")
  prefs.grid=prefs.rulerStyle!=="none";
  if (!Number.isInteger(prefs.hiddenMenus) || prefs.hiddenMenus<0 || prefs.hiddenMenus>7 || typeof prefs.quickPolish!=="boolean") throw Error("菜单设置异常");
  if (
    !["system", "light", "dark"].includes(prefs.theme) ||
    ![0, 1, 2, 3, 4, 5].includes(prefs.tone) ||
    typeof prefs.spaces !== "boolean"
  )
    throw Error("外观设置异常");
  if (
    !Number.isInteger(prefs.contentWidth) ||
    prefs.contentWidth < 30 ||
    prefs.contentWidth > 100 ||
    typeof prefs.firstLineIndent !== "boolean" ||
    typeof prefs.paragraphGap !== "boolean" ||
    !Number.isInteger(prefs.fontSize) ||
    typeof prefs.fontBold !== "boolean" ||
    !validInk(prefs.fontColor) ||
    prefs.fontSize < 12 ||
    prefs.fontSize > 32 ||
    (prefs.fontLineHeight !== 0 && !validLineRatio(prefs.fontLineHeight)) ||
    !Number.isInteger(prefs.lineHeight) ||
    prefs.lineHeight < prefs.fontSize + 4 ||
    prefs.lineHeight > 96 ||
    typeof prefs.terms !== "string"
  )
    throw Error("正文设置异常");
  const { minutes, copies, daily, monthly } = data.preferences;
  if (
    ![10, 20, 30].includes(minutes) ||
    ![copies, monthly].every((v) => Number.isSafeInteger(v) && v > 0) ||
    ![daily, prefs.modelDaily, prefs.otherDaily].every(
      (v) => Number.isSafeInteger(v) && v >= 0,
    ) ||
    copies > 100
  )
    throw Error("设置异常");
  data.trash ??= [];
  if (
    !Array.isArray(data.trash) ||
    data.trash.some(
      (x) =>
        !x || !Number.isSafeInteger(x.position) || x.position < 0 || !x.book ||
        (x.recycledAt !== undefined && (!Number.isSafeInteger(x.recycledAt) || x.recycledAt < 0)),
    )
  )
    throw Error("回收站异常");
  const piSessions=new Set<string>();
  const attachmentKeys = new Set<string>();
  for (const b of [...data.books, ...data.trash.map((x) => x.book)]) {
    if (b.dismissedHighlights !== undefined && (!Array.isArray(b.dismissedHighlights)
      || b.dismissedHighlights.some(name=>typeof name!=="string"||!name.trim())
      || new Set(b.dismissedHighlights).size!==b.dismissedHighlights.length)) throw Error("已取消的高亮名称异常");
    validateMiaobi(b.miaobi,b.localBookId);
    validateImportedStats(b.importedStats);
    validateArtist(b.artist);
    if(b.archive?.studyProjected!==undefined&&b.archive.studyProjected!==true)throw Error("拆书历史标记异常");
    if(b.archive?.artistProjected!==undefined&&b.archive.artistProjected!==true)throw Error("画师历史标记异常");
    if(b.archive?.miaobiProjected!==undefined&&b.archive.miaobiProjected!==true)throw Error("妙笔来源标记异常");
    validateResearchTasks(b.researchTasks);
    validateAgentBatches(b);
    validateAgentControls(b.agentControls);
    validateAgentCovers(b.agentCovers);
    if (b.attachmentScopes !== undefined) {
      if (!Array.isArray(b.attachmentScopes)) throw Error("附件登记异常");
      const threads = new Set<string>();
      for (const scope of b.attachmentScopes) {
        if (!scope || typeof scope.thread !== "string" || !scope.thread.trim() ||
            scope.thread.length > 512 || /[\0-\x1f\x7f]/.test(scope.thread) ||
            typeof scope.key !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(scope.key) ||
            threads.has(scope.thread) || attachmentKeys.has(scope.key))
          throw Error("附件与会话归属异常");
        threads.add(scope.thread);
        attachmentKeys.add(scope.key);
      }
    }
    if (b.profile !== undefined) validateProfile(b.profile);
    restoreWritingTags(b);
    if (b.resourceScopeId !== undefined && (typeof b.resourceScopeId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(b.resourceScopeId))) throw Error("写作资源归属异常");
    b.originalGroup ??= "";
    b.originalCover ??= "";
    b.groupOverride ??= null;
    b.coverOverride ??= null;
    if (
      typeof b.originalGroup !== "string" ||
      typeof b.originalCover !== "string" ||
      (b.groupOverride !== null && typeof b.groupOverride !== "string") ||
      (b.coverOverride !== null && typeof b.coverOverride !== "string")
    )
      throw Error("书架信息异常");
    if (
      (b.volumeNames !== undefined &&
        (!Array.isArray(b.volumeNames) ||
          b.volumeNames.some((v) => typeof v !== "string"))) ||
      (b.studyScan !== undefined && (!b.studyScan || !b.studySource ||
        ![b.studyScan.pages,b.studyScan.ocr,b.studyScan.blank].every(n=>Number.isSafeInteger(n) && n>=0 && n<=2000) ||
        !b.studyScan.pages || b.studyScan.ocr>b.studyScan.pages || b.studyScan.blank>b.studyScan.pages)) ||
      (b.studySource !== undefined && typeof b.studySource !== "boolean") ||
      typeof b.name !== "string" ||
      typeof b.notes !== "string" ||
      !Array.isArray(b.chapters) ||
      !Number.isInteger(b.index) ||
      (b.chapters.length ? !b.chapters[b.index] : b.index !== 0)
    )
      throw Error("章节索引异常");
    if(b.skills===undefined)b.skills=[];
    validateSkills(b.skills);
    verifyStudyProject(b.studyProject);
    if(b.studyProject&&!b.studySource)throw Error("拆书项目标记异常");
    verifyNotes(b.studyNotes,bookFields);
    b.agentContext ??= {记忆:"",故事状态:"",技能指令:""};
    validateMemories(b.memories,"book",data.authorMemories);
    validateThreadGroups(b.threadGroups);
    validateMaterials(b.materials);
    if([b.agentContext.记忆,b.agentContext.故事状态,b.agentContext.技能指令].some(v=>typeof v!=="string"))throw Error("对话参考异常");
    b.cards ??= [];
    validateCards(b.cards);syncTags(b.cards);
    if (b.stories !== undefined) {
      const owner = (b as typeof b & {legacy?: {book?: {id?: number|string}}}).legacy?.book?.id;
      validateStories(b.stories, String(owner ?? ""), true);
    }
    b.jot ??= "";
    const synced=b.cards.filter(x=>x.syncJot)
    if(synced.length>1||synced.some(x=>x.removed||x.content!==b.jot))throw Error("速记关联异常")
    if (typeof b.jot !== "string") throw Error("速记异常");
    b.plans ??= [];validatePlans(b.plans);
    b.runs ??= [];
    if (
      !Array.isArray(b.runs) ||
      b.runs.some(
        (r) =>
          !r ||
          (r.turn?.material!==undefined&&(!r.turn.material||!!r.revision||!!r.batchGoals||typeof r.applied!=="boolean"||
            (r.applied&&r.turn.material.declined)||(!r.applied&&r.turn.material.appliedEntityId!==undefined)))||
          (r.turn?.creation!==undefined&&(!r.turn.creation||!!r.revision||!!r.batchGoals||typeof r.applied!=="boolean"||
            (r.applied&&r.turn.creation.declined)||(!r.applied&&r.turn.creation.appliedBookId!==undefined)))||
          (r.resourceUsage!==undefined&&(!r.turn||!validUsage(r.resourceUsage)))||
          (r.batchScope!==undefined&&(!r.batchGoals||typeof r.batchScope!=="string"||r.batchScope.length>200||r.batchScope.includes("\0")))||
          (r.batchStyle!==undefined&&(!r.batchGoals||typeof r.batchStyle!=="string"||!r.batchStyle.trim()||r.batchStyle.length>120||/[\r\n\0]/.test(r.batchStyle)))||
          (r.agentMode!==undefined&&(!r.turn||!["pi","tools"].includes(r.agentMode)))||
          (r.agentTaskId!==undefined&&(!r.turn||typeof r.agentTaskId!=="string"||!new RegExp(taskIdPattern).test(r.agentTaskId)))||
          (r.batchGoals!==undefined&&(!r.turn||!Array.isArray(r.batchGoals)||!r.batchGoals.length||r.batchGoals.length>20||!r.batchGoals.every(goalText)))||
          (r.revision!==undefined&&(!r.turn||!r.revision||!Number.isSafeInteger(r.revision.key)||r.revision.key<1||
            typeof r.revision.base!=="string"||!/^[0-9a-f]{64}$/.test(r.revision.base)||
            typeof r.revision.title!=="string"||!r.revision.title.trim()||r.revision.title.length>120||
            (r.revision.verbatim!==undefined&&(typeof r.revision.verbatim!=="boolean"||(r.revision.verbatim&&!r.turn.question?.includes(r.output))))||
            (r.revision.declined!==undefined&&typeof r.revision.declined!=="boolean")||
            typeof r.output!=="string"||!r.output.trim()||r.output.length>chapterDraftLimit||
            (r.revision.range!==undefined&&!validRevisionRange(r.revision.range))))||
          (r.turn!==undefined&&(!validTurn(r.turn)||r.task!=="写作对话"))||
          (r.turn?.newChapter!==undefined&&(!!r.revision||!!r.batchGoals||typeof r.applied!=="boolean"||
            (r.applied&&r.turn.newChapter.declined)||typeof r.output!=="string"||!r.output.trim()||r.output.length>150000||
            (r.turn.newChapter.verbatim&&!r.turn.question.includes(r.output))))||
          (r.studyId!==undefined&&(!Number.isSafeInteger(r.studyId)||r.studyId<1||r.task!=="拆解"||!r.study))||
          (r.studyPart!==undefined&&(typeof r.studyPart!=="boolean"||r.task!=="全书报告"||!r.study))||
          (r.study!==undefined&&(typeof r.study!=="string"||!/^([a-f0-9]{64})$/.test(r.study)))||
          typeof r.task !== "string" ||
          typeof r.output !== "string" ||
          typeof r.model !== "string" ||
          !Number.isFinite(r.time),
      )
    )
      throw Error("工作流记录异常");
    validatePiNodes(b.runs,piSessions);
    validateLedgerBook(b);
    validateSteps(b);
    validateWorkflow(b);
    validateRecycle(b);
    const studyIds=new Set<number>(), studyChapterIds=new Set<number>();
    const agentKeys=new Set<number>();
    const memoryKeys=new Set<string>();
    for (const c of [...b.chapters, ...recycledChapters(b)]) {
      validateChapterPlan(c.prosePlan);
      if(c.created!==undefined&&(!Number.isSafeInteger(c.created)||c.created<0||c.created>8640000000000000))throw Error("章节创建时间无效");
      validateMemoryKey(c.memoryKey,memoryKeys);
      validateLedgerChapter(c);
      if(c.agentKey!==undefined){
        if(!Number.isSafeInteger(c.agentKey)||c.agentKey<1||agentKeys.has(c.agentKey))throw Error("改稿章节编号异常");
        agentKeys.add(c.agentKey);
      }
      verifyNotes(c.studyNotes,chapterFields,c.pace);
      validateStudyWork(c.studyWork);
      verifyPaceCard(c.agentPace);
      if(c.studyIndexKey!==undefined&&(!isStudyHash(c.studyIndexKey)||!c.studyChapterId))throw Error("拆书索引版本异常");
      if(c.studyChapterId!==undefined){
        if(!projectId(c.studyChapterId)||studyChapterIds.has(c.studyChapterId))throw Error("拆书章节编号异常");
        studyChapterIds.add(c.studyChapterId);
      }
      if(c.studyId!==undefined){
        if(!Number.isSafeInteger(c.studyId)||c.studyId<1||studyIds.has(c.studyId))throw Error("拆解章节编号异常");
        studyIds.add(c.studyId);
      }
      if(c.listened!==undefined&&typeof c.listened!=="boolean")throw Error("已听记录异常");
      c.listen??=0;
      if(!Number.isSafeInteger(c.listen)||c.listen<0)throw Error("听书断点异常");
      c.bookmark??=-1;
      if(!Number.isSafeInteger(c.bookmark)||c.bookmark< -1)throw Error("位置异常")
      c.volume ??= "第一卷";
      c.days ??= {};
      validateTextStats(c);
      c.aiDays ??= {};
      if(c.deductions!==undefined && (!c.deductions||typeof c.deductions!=="object"||Array.isArray(c.deductions)||Object.entries(c.deductions).some(([day,n])=>!Number.isSafeInteger(n)||n<0||n>(c.days[day]??0)-(c.aiDays[day]??0))))throw Error("会话统计异常");
      c.keyDays ??= {};
      c.pasteDays ??= {};
      for (const source of [c.keyDays, c.pasteDays]) {
        if (typeof source !== "object" || Array.isArray(source) ||
          Object.entries(source).some(([day, n]) =>
            !Number.isSafeInteger(n) || n < 0 ||
            (c.keyDays[day] ?? 0) + (c.pasteDays[day] ?? 0) + (c.aiDays[day] ?? 0) > (c.days[day] ?? 0)
          )) throw Error("输入来源统计异常");
      }
      c.saved ??= 0;
      if (c.edited !== undefined && !Number.isFinite(c.edited)) throw Error("章节修改时间异常");
      if (
        typeof c.volume !== "string" ||
        !Number.isFinite(c.saved) ||
        typeof c.aiDays !== "object" ||
        Array.isArray(c.aiDays) ||
        Object.entries(c.aiDays).some(
          ([day, n]) =>
            !Number.isSafeInteger(n) || n < 0 || n > (c.days[day] ?? 0),
        ) ||
        typeof c.days !== "object" ||
        Array.isArray(c.days) ||
        Object.values(c.days).some((n) => !Number.isSafeInteger(n) || n < 0)
      )
        throw Error("统计或卷异常");
      if (
        (c.formats != null &&
          (!Array.isArray(c.formats) || c.formats.length > c.history.length)) ||
        typeof c.title !== "string" ||
        typeof c.body !== "string" ||
        !Array.isArray(c.history) ||
        c.history.some((x) => typeof x !== "string")
      )
        throw Error("正文异常");
      validateChapterVersions(c);
    }
  }
  identify(data);
  if (!emptyShelf(data)) delete data.starterId;
  return data;
}
export const count = (text: string) =>
  Array.from(text.replace(/\s/g, "")).length;
type Chapter = ReturnType<typeof chapter>;
export function activeFormat(c: Pick<Chapter, "formatted" | "body">): Format {
  return c.formatted?.body === c.body ? c.formatted : null;
}
function align(c: Chapter) {
  c.formats ??= [];
  while (c.formats.length < c.history.length) c.formats.push(null);
  c.versionMeta ??= [];
  while (c.versionMeta.length < c.history.length) c.versionMeta.push(null);
}
export function snapshot(c: Chapter, remark = "编辑前快照", at = Date.now(), keep?: number) {
  align(c);
  const format = activeFormat(c);
  // An automatic snapshot can lack the displaced title and operation time.
  const rollback = remark.endsWith("替换前") || remark === "历史恢复前快照" || remark === "Agent采用前快照";
  if (!rollback && c.history[0] === c.body && sameJson(c.formats[0], format) &&
    (!c.versionMeta?.[0]?.title || c.versionMeta[0].title === c.title)) return false;
  const limit = keep ?? Math.max(20, c.history.length);
  c.history = [c.body, ...c.history].slice(0, limit);
  c.formats = [format, ...c.formats].slice(0, limit);
  c.versionMeta = [{
    title: c.title, createdAt: at, remoteVersion: c.versionBase ?? 0,
    source: remark === "手动快照" ? "manual" : "local", remark,
  }, ...c.versionMeta!].slice(0, limit);
  delete c.restoredMark;
  return true;
}
export function captureVersion(c: Chapter, at: number, retention = 20) {
  if (!captureDue(c, at)) return false;
  const keep = Number.isSafeInteger(retention) ? Math.min(100, Math.max(1,retention)) : 20;
  return snapshot(c,"本地自动快照",at,keep);
}
export function restore(c: Chapter, index: number, at = Date.now(), keep = 20) {
  if (!Number.isInteger(index) || index < 0 || index >= c.history.length)
    return false;
  align(c);
  const body = c.history[index], format = c.formats[index] ?? null;
  const title = c.versionMeta?.[index]?.title || c.title;
  if (body === c.body && sameJson(format,activeFormat(c)) && title === c.title) return false;
  // A restore is non-destructive: the selected entry and the displaced draft
  // are both available after the next cold start.
  const limit = Math.max(2, keep, c.history.length);
  snapshot(c,"历史恢复前快照",at,c.history.length + 1);
  if (c.history.length > limit) {
    // Never evict the selected version or the just-displaced draft.
    const discard = index + 1 === limit ? limit - 1 : limit;
    c.history.splice(discard, 1);
    c.formats.splice(discard, 1);
    c.versionMeta!.splice(discard, 1);
  }
  c.listen=0;
  c.body = body;
  c.title = title;
  c.edited = at;
  c.formatted = format;
  c.rich = activeFormat(c)?.doc ?? null;
  c.saved = 0;
  c.restoredMark = {at, words: versionWords(body)};
  return true;
}
type NodeJSON = DocumentNode;
// Plain Input reports the full string. Copy unedited runs and block attributes
// without mutating the objects held by older snapshots.
function patchDocument(
  format: NonNullable<Format>,
  start: number,
  end: number,
  insert: string,
): NodeJSON | null {
  const { doc, body } = format;
  const blocks = doc.content;
  // The full-string diff consumes a shared newline. Keep a newly inserted
  // line with the preceding block and the untouched next heading/list intact.
  if (start === end && body[start - 1] === "\n" && insert.endsWith("\n")) {
    start--;
    end--;
    insert = "\n" + insert.slice(0, -1);
  }
  if (blocks?.some(b => !["paragraph", "heading"].includes(b.type)))
    return patchNested(format, start, end, insert, patchDocument);
  if (!blocks?.length) return null;
  const lines: string[] = [];
  for (const block of blocks) {
    const line = blockText(block);
    if (line === null) return null;
    lines.push(line);
  }
  if (lines.join("\n") !== body) return null;
  function point(offset: number) {
    let i = 0;
    while (i < lines.length - 1 && offset > lines[i].length) {
      offset -= lines[i].length + 1;
      i++;
    }
    return { i, offset };
  }
  const a = point(start),
    z = point(end);
  if (!insert && a.i < z.i && !a.offset && !z.offset)
    return { ...doc, content: [...blocks.slice(0, a.i), ...blocks.slice(z.i)] };
  const left = sliceRuns(blocks[a.i], 0, a.offset);
  const right = sliceRuns(blocks[z.i], z.offset, lines[z.i].length);
  const style = (start !== end
    ? sliceRuns(blocks[a.i], a.offset, a.offset + 1)[0]
    : undefined) ??
    left.at(-1) ??
    right[0] ??
    (!lines[a.i] && blocks[a.i].type === "paragraph"
      ? continuedStyle(blocks[a.i - 1])
      : undefined) ?? { type: "text" };
  const inlineStyle = style.type === "text" ? style : { type: "text" };
  const parts = insert.split("\n");
  const before = start === end && !a.offset && insert.endsWith("\n");
  const middle = parts.map((text, i) => {
    const block =
      i === 0 && !before
        ? blocks[a.i]
        : i === parts.length - 1 && (before || z.i !== a.i)
          ? blocks[z.i]
          : { type: "paragraph" };
    const content = mergeRuns([
      ...(i ? [] : left),
      ...(text ? [{ ...inlineStyle, text }] : []),
      ...(i === parts.length - 1 ? right : []),
    ]);
    return { ...block, content };
  });
  return {
    ...doc,
    content: [...blocks.slice(0, a.i), ...middle, ...blocks.slice(z.i + 1)],
  };
}
// A confirmed rewrite knows the precise range, even when two adjacent
// styled runs contain identical letters. A shortest string diff may move
// the change into the other run. Decline lossy rewrites of unsupported nodes.
export function rewriteFormat(c: Pick<Chapter, "formatted" | "body" | "rich">, start: number, end: number, output: string) {
  const format = activeFormat(c);
  if (!format) return c.rich ? null : undefined;
  return patchDocument(format, start, end, output);
}
function plainChange(
  c: Chapter,
  text: string,
  start: number,
  end: number,
  insert: string,
) {
  const format = activeFormat(c);
  const doc = format ? patchDocument(format, start, end, insert) : null;
  if (format && !doc) snapshot(c);
  c.formatted = doc ? { body: text, doc } : null;
  c.rich = doc;
  c.body = text;
}
export function replace(
  c: ReturnType<typeof chapter>,
  find: string,
  value: string,
) {
  if (!find || !c.body.includes(find)) return;
  if (value !== find) c.edited = Date.now();
  c.listen=0;
  snapshot(c);
  if (!activeFormat(c)) {
    c.body = c.body.split(find).join(value);
    c.rich = null;
    c.formatted = null;
    return;
  }
  const indices: number[] = [];
  for (
    let i = c.body.indexOf(find);
    i >= 0;
    i = c.body.indexOf(find, i + find.length)
  )
    indices.push(i);
  for (const i of indices.reverse()) {
    plainChange(
      c,
      c.body.slice(0, i) + value + c.body.slice(i + find.length),
      i,
      i + find.length,
      value,
    );
  }
}

export function write(
  c: ReturnType<typeof chapter>,
  text: string,
  now = new Date(),
  ai = false,
  source?:"key"|"paste",
  account?:(day:string,delta:number,textDelta:number)=>void,
  formattedDoc?: DocumentNode,
) {
  if (c.body === text) return;
  c.edited = now.getTime();
  c.listen=0;
  // A native rich edit replaces the entire source document atomically. Keep
  // the first formatted original independently of the timed plain snapshots.
  if (formattedDoc && activeFormat(c) && !c.history.length)
    snapshot(c, "排版前快照", now.getTime());
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const prior=chapterCounts(c), next=chapterCounts(c,text);
  const delta=next.wordCount-prior.wordCount, textDelta=next.textWordCount-prior.textWordCount;
  recordWords(c,day,delta,textDelta,ai,source);
  if (!ai) account?.(day,delta,textDelta);
  // A native rich edit already contains the exact new document. Avoid
  // computing a second plain-text diff that would be discarded immediately.
  if (formattedDoc) {
    c.body = text;
    c.formatted = { body: text, doc: formattedDoc };
    c.rich = formattedDoc;
    return;
  }
  if (!activeFormat(c)) {
    c.body = text;
    c.rich = null;
    c.formatted = null;
    return;
  }
  let start = 0,
    end = c.body.length,
    to = text.length;
  while (start < end && start < to && c.body[start] === text[start]) start++;
  while (end > start && to > start && c.body[end - 1] === text[to - 1]) {
    end--;
    to--;
  }
  plainChange(c, text, start, end, text.slice(start, to));
}
export function volumeOrder(b: ReturnType<typeof book>) {
  return [
    ...new Set([...(b.volumeNames ?? []), ...b.chapters.map((c) => c.volume)]),
  ];
}
export function createVolume(b: ReturnType<typeof book>, name: string) {
  const title = name.trim();
  const volumes = volumeOrder(b);
  if (!title || volumes.includes(title)) return false;
  b.volumeNames = [...volumes, title];
  return true;
}
export function move(b: ReturnType<typeof book>, delta: number, whole = false) {
  const current = b.chapters[b.index];
  if (!current) return;
  const rows = whole ? volumeOrder(b) : b.chapters.map((_, i) => String(i));
  const i = whole ? rows.indexOf(current.volume) : b.index;
  const j = i + delta;
  if (j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  if (whole) {
    b.volumeNames = rows;
    b.chapters.sort((a, b) => rows.indexOf(a.volume) - rows.indexOf(b.volume));
  } else if (b.chapters[j].volume === current.volume)
    b.chapters = rows.map((n) => b.chapters[Number(n)]);
  b.index = b.chapters.indexOf(current);
}

export function splitTitle(title: string) {
  const match =
    /^(第[零〇一二三四五六七八九十百千万两0-9]+章)[ 　]+(.*)$/u.exec(title);
  return match
    ? { number: match[1], name: match[2] }
    : { number: "", name: title };
}
