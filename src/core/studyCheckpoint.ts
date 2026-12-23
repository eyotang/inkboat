import { validDetails, type ResultDetails } from "./studyResults.ts";
import { verifyRecipes, type StudyRecipe } from "./studyRecipes.ts";
export type StudyWork = {
  key: string;
  state: "pending" | "invalid" | "unavailable";
};
export function validateStudyWork(work: StudyWork | undefined) {
  if (work === undefined) return;
  if (
    !work ||
    typeof work.key !== "string" ||
    !/^[a-f0-9]{64}$/.test(work.key) ||
    !["pending", "invalid", "unavailable"].includes(work.state)
  )
    throw Error("拆书进度记录异常");
}

// External IDs identify the reference implementation's independent project and chapter keys.
// They are never interchangeable with a local book ID or a study card ID.
export type StudyFingerprint = {
  revision: string;
  sourceHash?: string;
  normalizedHashV2?: string;
};
export function isStudyHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
export type StudyProject = {
  attachmentLinks?: string[];
  importNotes?: string[];
  legacyParser?: true;
  repairNote?: string;
  repairHistory?: string;
  recipes?: StudyRecipe[];
  paidThreads?: [number, number][];
  fingerprint?: StudyFingerprint;
  id: number;
  author: string;
  mood: string;
  tags: string[];
  names: string[];
  created: string;
  updated: string;
};
export const projectId = (id: unknown): id is number =>
  Number.isSafeInteger(id) && id !== 0;
export function verifyStudyProject(p: StudyProject | undefined) {
  if (p === undefined) return;
  const f = p?.fingerprint;
  if (
    f !== undefined &&
    (!f ||
      !isStudyHash(f.revision) ||
      (f.sourceHash !== undefined && !isStudyHash(f.sourceHash)) ||
      (f.normalizedHashV2 !== undefined && !isStudyHash(f.normalizedHashV2)))
  )
    throw Error("拆书项目指纹异常");
  if (
    !p ||
    !projectId(p.id) ||
    (p.attachmentLinks!==undefined&&(!Array.isArray(p.attachmentLinks)||!p.attachmentLinks.every(isStudyHash))) ||
    (p.importNotes !== undefined &&
      (!Array.isArray(p.importNotes) ||
        !p.importNotes.every((n) => typeof n === "string"))) ||
    (p.legacyParser !== undefined && p.legacyParser !== true) ||
    (p.repairNote !== undefined && typeof p.repairNote !== "string") ||
    (p.repairHistory !== undefined && typeof p.repairHistory !== "string") ||
    (p.paidThreads !== undefined &&
      (!Array.isArray(p.paidThreads) ||
        !p.paidThreads.every(
          (pair) =>
            Array.isArray(pair) && pair.length === 2 && pair.every(projectId),
        ))) ||
    ![p.author, p.mood, p.created, p.updated].every(
      (s) => typeof s === "string",
    ) ||
    ![p.names, p.tags].every(
      (list) => Array.isArray(list) && list.every((s) => typeof s === "string"),
    ) ||
    [p.created, p.updated].some((s) => s && !Number.isFinite(Date.parse(s)))
  )
    throw Error("拆书项目资料异常");
  verifyRecipes(p.recipes, p.id);
}
let lastId = 0;
export function nextStudyId() {
  lastId = Math.max(Date.now() * 1000, lastId + 1);
  return -lastId;
}
export function newStudyProject(): StudyProject {
  const iso = new Date().toISOString();
  return {
    id: nextStudyId(),
    author: "",
    mood: "",
    tags: [],
    names: [],
    created: iso,
    updated: iso,
  };
}

export type PaceCard = {
  details?: ResultDetails;
  document?: string;
  key: string;
  oneLine: string;
  payoffCount: number;
  payoffPeak: number;
  payoffTypes: string[];
  info: number;
  endHook?: { type: string; strength?: number };
};
export function verifyPaceCard(c: PaceCard | undefined) {
  if (c === undefined) return;
  if (
    !c ||
    !isStudyHash(c.key) ||
    (c.details !== undefined && !validDetails(c.details)) ||
    (c.document !== undefined && typeof c.document !== "string") ||
    typeof c.oneLine !== "string" ||
    ![c.payoffCount, c.payoffPeak, c.info].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !Array.isArray(c.payoffTypes) ||
    c.payoffTypes.length > c.payoffCount ||
    !c.payoffTypes.every((t) => typeof t === "string") ||
    (c.endHook !== undefined &&
      (!c.endHook ||
        typeof c.endHook.type !== "string" ||
        (c.endHook.strength !== undefined &&
          !Number.isSafeInteger(c.endHook.strength))))
  )
    throw Error("章节卡节奏数据异常");
}
