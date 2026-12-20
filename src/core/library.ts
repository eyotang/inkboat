import { textBlocks } from "./textBlocks.ts";
import { validatePromptEdits, type PromptEdits } from "./prompts/catalog.ts";
import {verifyNotes,chapterFields,bookFields,type Notes} from "./journal.ts";
import {validateSkills,type Skill} from "./skills.ts";

import {validatePlans,type Plan} from "./plans.ts";
import {identify} from "./identity.ts";
import {homeItems,type Feature} from "./palette.ts";
import {validFolder} from "./folders.ts";
import {voices,rates} from "./reading.ts";
import {type Step,validateSteps,goalText} from "./queue.ts";
import {type StudyWork,validateStudyWork} from "./studyCheckpoint.ts";
import { type Card, syncTags,validateCards } from "./cards.ts";
export interface DocumentNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocumentNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}
type Format = null | { body: string; doc: DocumentNode };
export const chapter = (n: number) => ({
  ...({} as {agentKey?:number}),
  ...({} as {studyId?:number;studyNotes?:Notes;pace?:number;studyWork?:StudyWork}),
  listen:0,
  bookmark:-1,
  step:null as Step|null,
  volume: "第一卷",
  formatted: null as Format,
  rich: null as DocumentNode | null,
  formats: [] as Format[],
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
  ...({} as { studySource?: boolean }),
  localBookId: 0,
  originalGroup: "",
  groupOverride: null as null | string,
  originalCover: "",
  coverOverride: null as null | string,
  archive: null as null | { source: string; batch: string },
  name: "作品 " + n,
  notes: "",
  jot: "",
  ...({} as {studyNotes?:Notes}),
  skills: [] as Skill[],
  agentContext: {记忆:"",故事状态:"",技能指令:""},
  cards: [] as Card[],
  plans: [] as Plan[],
  runs: [] as import("./writing.ts").Run[],
  volumeNames: [] as string[],
  chapters: [chapter(1)],
  index: 0,
});
export const defaults = {
  fontSize: 19,
  lineHeight: 34,
  theme: "system" as "system" | "light" | "dark",
  tone: 0,
  spaces: false,
  hiddenMenus: 0,
  hiddenHome: [] as Feature[],
  quickPolish: false,
  archiveDir:"",
  phoneWidth:375,shape:"灵动岛",
  challenge:0,
  voice:"Tingting",rate:180,
  scale:0,grid:false,pulse:false,paper:"",
  terms: "",
  minutes: 10,
  copies: 12,
  daily: 2000,
  modelDaily: 1000,
  otherDaily: 1000,
  monthly: 60000,
};
export const initial = () => ({
  lastBookId:1,
  books: [{...book(1),localBookId:1}],
  groupNames:[] as string[],
  prompts:[] as Card[],
  promptEdits: {} as PromptEdits,
  trash: [] as { book: ReturnType<typeof book>; position: number }[],
  index: 0,
  preferences: { ...defaults },
});
export type Library = ReturnType<typeof initial>;
export function decode(raw: string | null | undefined): Library {
  if (raw == null) return initial();
  const data: Library = JSON.parse(raw);
  if (
    !Array.isArray(data.books) ||
    !Number.isInteger(data.index) ||
    !data.books[data.index]
  )
    throw Error("作品索引异常");
  data.promptEdits ??= {};
  validatePromptEdits(data.promptEdits);
  data.prompts??=[];
  validateCards(data.prompts);
  if(data.prompts.some(c=>c.kind!=="提示词"||c.node!==undefined||c.links!==undefined))throw Error("全局提示词异常");
  data.groupNames??=[]
  if(!Array.isArray(data.groupNames)||data.groupNames.some(g=>typeof g!=="string"||!g.trim())||new Set(data.groupNames).size!==data.groupNames.length)throw Error("分组目录异常")
  data.preferences ??= { ...defaults };
  const prefs = data.preferences;
  prefs.fontSize ??= defaults.fontSize;
  prefs.lineHeight ??= defaults.lineHeight;
  prefs.terms ??= "";
  prefs.modelDaily ??= defaults.modelDaily;
  prefs.otherDaily ??= defaults.otherDaily;
  prefs.theme ??= "system";
  prefs.tone ??= 0;
  prefs.spaces ??= false;
  prefs.hiddenMenus ??= 0;
  prefs.hiddenHome ??= [];
  if (!Array.isArray(prefs.hiddenHome) || prefs.hiddenHome.some(v=>!homeItems.includes(v)))
    throw Error("首页菜单设置异常");
  prefs.quickPolish ??= false;
  prefs.archiveDir??="";
  if(prefs.archiveDir!==""&&!validFolder(prefs.archiveDir))throw Error("备份目录异常")
  prefs.phoneWidth??=375;prefs.shape??="灵动岛";
  if(![320,375,390,430].includes(prefs.phoneWidth)||!["刘海屏","灵动岛","挖孔屏"].includes(prefs.shape))throw Error("预览设置异常")
  prefs.challenge??=0;
  if(![0,10,20,60,300].includes(prefs.challenge))throw Error("挑战设置异常")
  prefs.voice??="Tingting";prefs.rate??=180;
  if(!voices.includes(prefs.voice)||!rates.includes(prefs.rate))throw Error("朗读设置异常");
  prefs.scale??=0
  prefs.grid??=false
  prefs.pulse??=false
  prefs.paper??=""
  if(![0,0.9,1,1.1].includes(prefs.scale)||typeof prefs.grid!=="boolean"||typeof prefs.pulse!=="boolean"||typeof prefs.paper!=="string"||(prefs.paper&&(prefs.paper.length>2796240||!/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(prefs.paper))))throw Error("纸张设置异常")
  if (!Number.isInteger(prefs.hiddenMenus) || prefs.hiddenMenus<0 || prefs.hiddenMenus>7 || typeof prefs.quickPolish!=="boolean") throw Error("菜单设置异常");
  if (
    !["system", "light", "dark"].includes(prefs.theme) ||
    ![0, 1, 2, 3].includes(prefs.tone) ||
    typeof prefs.spaces !== "boolean"
  )
    throw Error("外观设置异常");
  if (
    !Number.isInteger(prefs.fontSize) ||
    prefs.fontSize < 12 ||
    prefs.fontSize > 32 ||
    !Number.isInteger(prefs.lineHeight) ||
    prefs.lineHeight < prefs.fontSize + 4 ||
    prefs.lineHeight > 64 ||
    typeof prefs.terms !== "string"
  )
    throw Error("正文设置异常");
  const { minutes, copies, daily, monthly } = data.preferences;
  if (
    ![10, 20, 30].includes(minutes) ||
    ![copies, daily, monthly, prefs.modelDaily, prefs.otherDaily].every(
      (v) => Number.isSafeInteger(v) && v > 0,
    ) ||
    copies > 100
  )
    throw Error("设置异常");
  data.trash ??= [];
  if (
    !Array.isArray(data.trash) ||
    data.trash.some(
      (x) =>
        !x || !Number.isSafeInteger(x.position) || x.position < 0 || !x.book,
    )
  )
    throw Error("回收站异常");
  for (const b of [...data.books, ...data.trash.map((x) => x.book)]) {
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
    verifyNotes(b.studyNotes,bookFields);
    b.agentContext ??= {记忆:"",故事状态:"",技能指令:""};
    if([b.agentContext.记忆,b.agentContext.故事状态,b.agentContext.技能指令].some(v=>typeof v!=="string"))throw Error("对话参考异常");
    b.cards ??= [];
    validateCards(b.cards);syncTags(b.cards);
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
          (r.batchGoals!==undefined&&(!r.turn||!Array.isArray(r.batchGoals)||!r.batchGoals.length||r.batchGoals.length>20||!r.batchGoals.every(goalText)))||
          (r.revision!==undefined&&(!r.turn||!r.revision||!Number.isSafeInteger(r.revision.key)||r.revision.key<1||
            typeof r.revision.base!=="string"||!/^[0-9a-f]{64}$/.test(r.revision.base)||
            typeof r.revision.title!=="string"||!r.revision.title.trim()||r.revision.title.length>120||
            (r.revision.verbatim!==undefined&&(typeof r.revision.verbatim!=="boolean"||(r.revision.verbatim&&!r.turn.question?.includes(r.output))))||
            (r.revision.declined!==undefined&&typeof r.revision.declined!=="boolean")||
            typeof r.output!=="string"||!r.output.trim()||r.output.length>12000))||
          (r.turn!==undefined&&(!r.turn||(r.turn.group!==undefined&&typeof r.turn.group!=="string")||(r.turn.removed!==undefined&&typeof r.turn.removed!=="boolean")||typeof r.turn.thread!=="string"||typeof r.turn.question!=="string"||r.task!=="写作对话"))||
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
    validateSteps(b);
    const studyIds=new Set<number>();
    const agentKeys=new Set<number>();
    for (const c of b.chapters) {
      if(c.agentKey!==undefined){
        if(!Number.isSafeInteger(c.agentKey)||c.agentKey<1||agentKeys.has(c.agentKey))throw Error("改稿章节编号异常");
        agentKeys.add(c.agentKey);
      }
      verifyNotes(c.studyNotes,chapterFields,c.pace);
      validateStudyWork(c.studyWork);
      if(c.studyId!==undefined){
        if(!Number.isSafeInteger(c.studyId)||c.studyId<1||studyIds.has(c.studyId))throw Error("拆解章节编号异常");
        studyIds.add(c.studyId);
      }
      c.listen??=0;
      if(!Number.isSafeInteger(c.listen)||c.listen<0)throw Error("听书断点异常");
      c.bookmark??=-1;
      if(!Number.isSafeInteger(c.bookmark)||c.bookmark< -1)throw Error("位置异常")
      c.volume ??= "第一卷";
      c.days ??= {};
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
    }
  }
  identify(data);
  return data;
}
export const count = (text: string) =>
  Array.from(text.replace(/\s/g, "")).length;
type Chapter = ReturnType<typeof chapter>;
export function activeFormat(c: Chapter): Format {
  return c.formatted?.body === c.body ? c.formatted : null;
}
function align(c: Chapter) {
  c.formats ??= [];
  while (c.formats.length < c.history.length) c.formats.push(null);
}
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => sameJson(v, b[i]))
    );
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(b, k) &&
        sameJson(
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
        ),
    )
  );
}
export function snapshot(c: Chapter) {
  align(c);
  const format = activeFormat(c);
  if (c.history[0] === c.body && sameJson(c.formats[0], format)) return;
  const limit = Math.max(10, c.history.length);
  c.history = [c.body, ...c.history].slice(0, limit);
  c.formats = [format, ...c.formats].slice(0, limit);
}
export function restore(c: Chapter, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= c.history.length)
    return;
  align(c);
  const before = activeFormat(c);
  // 恢复时只在历史中缺少当前正文和格式组合时留存。旧记录不作全局去重。
  const same = (i: number) =>
    c.history[i] === c.body && sameJson(c.formats[i] ?? null, before);
  if (same(index)) return;
  if (!c.history.some((_, i) => same(i))) {
    c.history.push(c.body);
    c.formats.push(before);
  }
  c.listen=0;
  c.body = c.history.splice(index, 1)[0];
  c.formatted = c.formats.splice(index, 1)[0] ?? null;
  c.rich = activeFormat(c)?.doc ?? null;
  c.saved = 0;
}
type NodeJSON = DocumentNode;
// Preserve the surrounding quote or list when a plain edit stays in one block.
function patchNested(format: NonNullable<Format>, start: number, end: number, insert: string) {
  if (insert.includes("\n")) return null;
  for (const {node, text, offset} of textBlocks(format.doc, format.body)) {
    if (start < offset || end > offset + text.length) continue;
    const updated = patchDocument(
      { body:text, doc:{type:"doc",content:[node]} }, start-offset, end-offset, insert,
    )?.content?.[0];
    if (!updated) return null;
    const replace = (block:NodeJSON):NodeJSON => {
      if (block === node) return updated;
      if (!block.content) return block;
      const content = block.content.map(replace);
      return content.some((c,j)=>c!==block.content![j]) ? {...block,content} : block;
    };
    return replace(format.doc);
  }
  return null;
}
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
  if (blocks?.some(b => !["paragraph", "heading"].includes(b.type)))
    return patchNested(format,start,end,insert);
  if (
    !blocks?.length ||
    blocks.some(
      (b) =>
        b.content?.some(
          (t) =>
            t.type !== "text" ||
            typeof t.text !== "string" ||
            t.text.includes("\n"),
        ),
    )
  )
    return null;
  const lines = blocks.map((b) => b.content?.map((t) => t.text).join("") ?? "");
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
  function runs(block: NodeJSON, from: number, to: number) {
    let pos = 0;
    const out: NodeJSON[] = [];
    for (const node of block.content ?? []) {
      const text = node.text!.slice(
        Math.max(0, from - pos),
        Math.max(0, to - pos),
      );
      if (text) out.push({ ...node, text });
      pos += node.text!.length;
    }
    return out;
  }
  const left = runs(blocks[a.i], 0, a.offset);
  const right = runs(blocks[z.i], z.offset, lines[z.i].length);
  const style = (start !== end
    ? runs(blocks[a.i], a.offset, a.offset + 1)[0]
    : undefined) ??
    left.at(-1) ??
    right[0] ?? { type: "text" };
  const parts = insert.split("\n");
  const middle = parts.map((text, i) => {
    const block =
      i === 0
        ? blocks[a.i]
        : i === parts.length - 1 && z.i !== a.i
          ? blocks[z.i]
          : { type: "paragraph" };
    const content: NodeJSON[] = [];
    for (const node of [
      ...(i ? [] : left),
      ...(text ? [{ ...style, text }] : []),
      ...(i === parts.length - 1 ? right : []),
    ]) {
      const last = content.at(-1);
      if (last && sameJson({ ...last, text: "" }, { ...node, text: "" }))
        last.text += node.text!;
      else content.push(node);
    }
    return { ...block, content };
  });
  return {
    ...doc,
    content: [...blocks.slice(0, a.i), ...middle, ...blocks.slice(z.i + 1)],
  };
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
  account?:(day:string,delta:number)=>void,
) {
  if (c.body === text) return;
  c.listen=0;
  if (c.body && (!c.saved || now.getTime() - c.saved >= 60000)) {
    snapshot(c);
    c.saved = now.getTime();
  }
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  c.days ??= {};
  const delta=count(text)-count(c.body);
  const added = Math.max(0,delta);
  c.days[day] = (c.days[day] ?? 0) + added;
  if (ai) {
    c.aiDays ??= {};
    c.aiDays[day] = (c.aiDays[day] ?? 0) + added;
  } else if(source && added){
    const counts=source==="key"?(c.keyDays??={}):(c.pasteDays??={});
    counts[day]=(counts[day]??0)+added;
  }
  if (!ai) account?.(day,delta);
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
