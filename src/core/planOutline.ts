import {
  normalizeWorkflowVolume,
  volumeTargetCount,
  type WorkflowVolume,
} from "./workflowVolume.ts";
// The reference implementation 2.1.3 stores both the editor form (chapters keyed by volumeId)
// and the generated payload (chapters nested in volumes). Keep the original
// stage, range and placeholder metadata when a user edits individual fields.
export type OutlineChapter = {
  id?: string;
  volumeId?: string;
  stageId?: string;
  chapterNo?: number;
  title: string;
  summary: string;
  expanded?: boolean;
};
export type OutlineVolume = WorkflowVolume & {
  id?: string;
  chapters: OutlineChapter[];
};
export type Outline = {
  title: string;
  volumes: OutlineVolume[];
  intro?: string;
  storyHook?: string;
  worldItems?: string[];
  selectedVolumeId?: string;
  selectedTitleId?: string;
  titleOptions?: { id: string; name: string }[];
};
export const outlineHelp = "首行书名，其后每行一个章题";
const volumePattern =
  /^(?:第[零〇一二三四五六七八九十百千万两0-9０-９]+卷|卷[零〇一二三四五六七八九十百千万两0-9０-９]+|分?卷[：:])/;
const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
const field = (v: unknown) => (typeof v === "string" ? v : "");
function row(value: string) {
  const split = value.search(/[|｜]/);
  return split < 0
    ? { title: value, summary: "" }
    : {
        title: value.slice(0, split).trim(),
        summary: value.slice(split + 1).trim(),
      };
}
function plain(text: string): Outline {
  const [first = "", ...rest] = lines(text);
  const title = first.replace(/^#+\s+|^书名[：:]\s*/, "");
  const volumes: OutlineVolume[] = [];
  for (const raw of rest) {
    const line = raw.replace(/^#+\s+/, "");
    const value = row(line);
    const header = value.title.match(/^【(.+?)】(.*)$/);
    const name = header ? (header[1] + " " + header[2]).trim() : value.title;
    if (volumePattern.test(name)) {
      volumes.push({
        ...value,
        title: name.replace(/^分?卷[：:]\s*/, ""),
        chapters: [],
      });
    } else {
      if (!volumes.length)
        volumes.push({ title: "第一卷", summary: "", chapters: [] });
      volumes[volumes.length - 1].chapters.push(value);
    }
  }
  return { title, volumes };
}
type RecordRow = Record<string, unknown>;
function list(value: unknown): RecordRow[] {
  if (value == null) return [];
  if (
    !Array.isArray(value) ||
    value.some((v) => !v || typeof v !== "object" || Array.isArray(v))
  )
    throw Error("请核对大纲的分卷与章节列表");
  return value;
}
const id = (value: unknown) =>
  typeof value === "number" ? String(value) : field(value);
const hasValue = (value: unknown) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
function stageList(value: unknown) {
  return typeof value === "string"
    ? value
        .split(/[；;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : value;
}
function volumeSummary(v: RecordRow) {
  if (v.summary !== undefined) return field(v.summary);
  return [
    ["目标", "mainGoal"],
    ["敌人", "stageEnemy"],
    ["资源", "upgradeResources"],
    ["爽点", "爽点回收"],
    ["钩子", "chapterHooks"],
  ]
    .flatMap(([label, key]) => (field(v[key]) ? [label + "：" + v[key]] : []))
    .join("；");
}
export function outlineTarget(volume: OutlineVolume) {
  const count = Number(volume.chapterCount) || Number(volume.chapterRange?.max);
  return Math.max(
    volume.chapters.length,
    Number.isSafeInteger(count) ? count : 0,
  );
}
export function outlineRange(volume: OutlineVolume) {
  const count = Math.max(1, outlineTarget(volume));
  const min =
    Number(volume.chapterRange?.min) || Math.max(1, Math.floor(count * 0.8));
  const max = Number(volume.chapterRange?.max) || Math.ceil(count * 1.2);
  return { min, max };
}
export function changeRange(
  volume: OutlineVolume,
  key: "min" | "max",
  value: number,
) {
  const range = outlineRange(volume);
  if (!Number.isSafeInteger(value)) return;
  if (key === "min") range.min = Math.max(1, Math.min(value, range.max));
  else range.max = Math.max(range.min, value);
  volume.chapterRange = range;
  volume.chapterCountMode = "dynamic";
  volume.chapterCount = Math.round((range.min + range.max) / 2);
}
function structured(text: string): Outline {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw Error("请核对大纲 JSON 格式");
  }
  if (hasValue(obj.outline)) obj = obj.outline;
  const { volumes, chapters, titleOptions, ...other } = obj;
  const options = list(titleOptions).map((v, i) => ({
    ...v,
    id: id(v.id) || "title-" + (i + 1),
    name: field(v.name),
  }));
  const selected =
    options.find((v) => v.id === id(obj.selectedTitleId)) ?? options[0];
  const groups = list(volumes);
  if (!groups.length) groups.push({ title: "第一卷" });
  const reserved = new Set(groups.map((v) => id(v.id)));
  const byId = new Map<string, number>();
  const result = groups.map((v, i) => {
    let volumeId = id(v.id);
    if (!volumeId) {
      let next = i + 1;
      do {
        volumeId = "vol-" + next++;
      } while (reserved.has(volumeId));
      reserved.add(volumeId);
    }
    if (byId.has(volumeId)) throw Error("卷编号重复，请先修改");
    byId.set(volumeId, i);
    const stages = list(v.stages).map((s) => ({
      ...s,
      ...(s.id === undefined ? {} : { id: id(s.id) }),
      title: s.title ?? s.name,
      goal: s.goal ?? s.summary,
      endState: s.endState ?? s.payoff,
      mustHappen: stageList(s.mustHappen ?? s.requiredEvents),
      forbidden: stageList(s.forbidden ?? s.mustNotHappen),
      allowedNewElements: stageList(s.allowedNewElements),
    }));
    return {
      ...v,
      id: volumeId,
      title:
        v.title === undefined
          ? field(v.name) || "第" + (id(v.volume) || i + 1) + "卷"
          : field(v.title),
      summary: volumeSummary(v),
      ...(stages.length ? { stages } : {}),
      chapters: list(v.chapters),
    };
  });
  // Original normalizeChapters gives nested chapters precedence when both
  // editor and payload representations are present in the same object.
  const flat = result.some((v) => v.chapters.length) ? [] : list(chapters);
  for (const c of flat) {
    const i = id(c.volumeId) ? byId.get(id(c.volumeId)) : 0;
    if (i === undefined) throw Error("有章节找不到所属分卷");
    result[i].chapters.push(c);
  }
  const oldIntro = Array.isArray(obj.infoItems)
    ? obj.infoItems.find((item: RecordRow) =>
        ["简介", "作品简介", "作品介绍"].includes(field(item?.label)),
      )?.value
    : "";
  const world = obj.worldSetting;
  const worldItems = world
    ? [world.background, world.coreRule, world.highConcept]
        .map(field)
        .filter(Boolean)
    : [];
  return {
    ...other,
    title: selected?.name || field(obj.title),
    intro: field(obj.intro) || field(oldIntro),
    ...(obj.storyHook === undefined && field(obj.summary)
      ? { storyHook: obj.summary }
      : {}),
    ...(obj.worldItems === undefined && worldItems.length
      ? { worldItems }
      : {}),
    ...(options.length
      ? { titleOptions: options, selectedTitleId: selected.id }
      : {}),
    ...(obj.selectedVolumeId !== undefined
      ? { selectedVolumeId: id(obj.selectedVolumeId) }
      : {}),
    volumes: result.map((v) => ({
      ...v,
      chapters: v.chapters.map((c, i) => ({
        ...c,
        title: c.title === undefined ? "第" + (i + 1) + "章" : field(c.title),
        summary: field(c.summary ?? c.goal ?? c.outline),
        ...(c.expanded === true ||
        (c.expanded === undefined &&
          /^(?:本章为系统占位章纲|本卷第\s*\d+\s*个推进点[：:])/.test(
            field(c.summary).trim(),
          ))
          ? { expanded: true }
          : {}),
      })),
    })),
  };
}
export function readOutline(raw: string): Outline {
  const text = raw
    .trim()
    .replace(/^<think>[\s\S]*?<\/think>\s*(?=\{|```)/i, "")
    .replace(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i, "$1")
    .trim();
  return text.startsWith("{") ? structured(text) : plain(text);
}
export function renameOutline(doc: Outline, title: string, id?: string) {
  const option =
    doc.titleOptions?.find((item) => item.id === (id ?? doc.selectedTitleId)) ??
    doc.titleOptions?.[0];
  if (option) {
    option.name = title;
    doc.selectedTitleId = option.id;
  }
  doc.title = title;
}
export function parseOutline(text: string) {
  const plan = readOutline(text);
  const name = plan.title.trim();
  const titles = plan.volumes.flatMap((v) =>
    v.chapters.map((c) => c.title.trim()),
  );
  if (!name || !plan.volumes.length) throw Error(outlineHelp);
  const targets = plan.volumes.map((v) =>
    volumeTargetCount(normalizeWorkflowVolume(v), v.chapters.length),
  );
  if (!titles.length && !targets.some((n) => n > 0)) throw Error(outlineHelp);
  if (!Number.isSafeInteger(targets.reduce((n, x) => n + x, 0)))
    throw Error("请核对全书章节数量");
  const names = new Set<string>();
  for (const [index, volume] of plan.volumes.entries()) {
    const title = volume.title.trim();
    if (!title) throw Error("请填写卷名");
    if (names.has(title)) throw Error("卷名重复，请先修改：" + title);
    if (!targets[index]) throw Error("请为「" + title + "」添加章节");
    if (volume.chapters.some((c) => !c.title.trim()))
      throw Error("请补全「" + title + "」的章题");
    names.add(title);
  }
  return { name, titles, volumes: plan.volumes, intro: plan.intro };
}

// A partial list is usable only if each entry names a unique chapter. Never
// attach the next chapter's details to an earlier one when a line is missing.
export function chapterDetails(titles: string[], raw = "") {
  const details = lines(raw);
  const positions = new Map<string, number>();
  titles.forEach((title, i) =>
    positions.set(title, positions.has(title) ? -1 : i),
  );
  const assigned = new Map<number, string>();
  const entries = details.map((value) => row(value));
  if (entries.some((item) => item.summary)) {
    for (const entry of entries) {
      const i = positions.get(entry.title);
      if (i === undefined || i < 0 || !entry.summary || assigned.has(i))
        continue;
      assigned.set(i, entry.summary);
    }
  } else if (details.length === titles.length) {
    details.forEach((line, i) => assigned.set(i, line));
  } else if (titles.length === 1 && raw.trim()) assigned.set(0, raw.trim());
  return assigned;
}
