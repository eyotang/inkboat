// Persist only the fields the writer consumes. The editable original outline
// can carry additional UI data and IDs that are not part of a generation.
export type WorkflowStage = {
  id?: string;
  startChapter?: number;
  endChapter?: number;
  title?: string;
  goal?: string;
  startState?: string;
  endState?: string;
  mustHappen?: string[];
  forbidden?: string[];
  allowedNewElements?: string[];
};
export type WorkflowVolume = {
  title: string;
  summary: string;
  chapterCount?: number;
  chapterCountMode?: "fixed" | "dynamic";
  chapterRange?: { min?: number; max: number };
  stages?: WorkflowStage[];
};
const fields = ["id", "title", "goal", "startState", "endState"] as const;
const lists = ["mustHappen", "forbidden", "allowedNewElements"] as const;
const count = (v: number) => Number.isSafeInteger(v) && v >= 0;
function validStage(stage: WorkflowStage) {
  return (
    !!stage &&
    typeof stage === "object" &&
    !Array.isArray(stage) &&
    (stage.startChapter === undefined || count(stage.startChapter)) &&
    (stage.endChapter === undefined || count(stage.endChapter)) &&
    fields.every(
      (key) => stage[key] === undefined || typeof stage[key] === "string",
    ) &&
    lists.every(
      (key) =>
        stage[key] === undefined ||
        (Array.isArray(stage[key]) &&
          stage[key].every((s) => typeof s === "string")),
    )
  );
}
export function validWorkflowVolume(v: WorkflowVolume) {
  const range = v?.chapterRange;
  return (
    !!v &&
    typeof v.title === "string" &&
    typeof v.summary === "string" &&
    (v.chapterCount === undefined || count(v.chapterCount)) &&
    (v.chapterCountMode === undefined ||
      v.chapterCountMode === "fixed" ||
      v.chapterCountMode === "dynamic") &&
    (range === undefined ||
      (!!range &&
        count(range.max) &&
        (range.min === undefined ||
          (count(range.min) && range.min <= range.max)))) &&
    (v.stages === undefined ||
      (Array.isArray(v.stages) && v.stages.every(validStage)))
  );
}
export function volumeTargetCount(
  volume: WorkflowVolume,
  materialized: number,
) {
  return Math.max(
    materialized,
    volume.chapterCount || volume.chapterRange?.max || 0,
  );
}
function numeric(raw: unknown) {
  return typeof raw === "string" && /^\d+$/.test(raw.trim())
    ? Number(raw.trim())
    : (raw as number);
}
function stageValue(stage: WorkflowStage) {
  if (!validStage(stage)) throw Error("分卷阶段信息无效");
  const result: WorkflowStage = {};
  if (stage.startChapter !== undefined)
    result.startChapter = stage.startChapter;
  if (stage.endChapter !== undefined) result.endChapter = stage.endChapter;
  for (const key of fields)
    if (stage[key]?.trim()) result[key] = stage[key].trim();
  for (const key of lists)
    if (stage[key]?.length)
      result[key] = [
        ...new Set(stage[key].map((s) => s.trim()).filter(Boolean)),
      ];
  return result;
}
export function normalizeWorkflowVolume(v: WorkflowVolume): WorkflowVolume {
  const result: WorkflowVolume = {
    title: v.title.trim(),
    summary: v.summary.trim(),
  };
  if (v.chapterCount != null) result.chapterCount = numeric(v.chapterCount);
  if (v.chapterCountMode === "fixed" || v.chapterCountMode === "dynamic")
    result.chapterCountMode = v.chapterCountMode;
  if (v.chapterRange != null) {
    const { min, max } = v.chapterRange;
    result.chapterRange = {
      max: numeric(max),
      ...(min != null ? { min: numeric(min) } : {}),
    };
  }
  if (v.stages != null) {
    if (!Array.isArray(v.stages)) throw Error("分卷阶段信息无效");
    result.stages = v.stages.map(stageValue);
  }
  if (!validWorkflowVolume(result))
    throw Error("请核对「" + result.title + "」的章节数量与范围");
  return result;
}
