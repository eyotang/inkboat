import { preserveRepairs } from "./repairArchive.ts";
import { writeRecipeDeletions } from "./recipeArchive.ts";
import {generatedCard,restoreGeneratedCard} from "./generatedCard.ts";
import {paceArchive} from "./paceArchive.ts";
import { checkpointState, studyWords } from "../core/studyWork.ts";
import {
  restoreFingerprint,
  writeFingerprint,
  refreshDirectoryVersion,
  validDirectoryVersion,
} from "./studyFingerprint.ts";
import { digest } from "./digest.ts";
import {
  nextStudyId as nextId,
  verifyStudyProject,
} from "../core/studyCheckpoint.ts";
import { verifyNotes, chapterFields, bookFields } from "../core/journal.ts";
import { book, chapter } from "../core/library.ts";
import { studyPlan } from "../core/report.ts";
import { paragraphs, parseChapter, parseReport } from "../core/analysis.ts";
import type { Run } from "../core/writing.ts";

export const studyFile = "idb/breakdown.json";
const db = "ew-local-breakdown";
type Project = ReturnType<typeof book>;
export const studyHash = (s: string) => digest(new TextEncoder().encode(s));
function valid(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why);
}
function record(value: unknown) {
  valid(
    value && typeof value === "object" && !Array.isArray(value),
    "拆书记录格式异常",
  );
  return value as Record<string, unknown>;
}
function checkId(id: unknown): asserts id is number {
  valid(
    typeof id === "number" && Number.isSafeInteger(id) && id !== 0,
    "拆书编号异常",
  );
}
function imported(task: Run["task"], study: string, output: unknown): Run {
  return {
    task,
    model: "砚舟导入",
    study,
    output: JSON.stringify(output),
    time: Date.now(),
    applied: false,
    inputTokens: 0,
    outputTokens: 0,
  };
}
// Import the IDB table into fresh works. Never apply settings or replace a library.
export function readStudyTable(
  raw: Uint8Array,
  warn?: (message: string) => void,
  full = false,
) {
  valid(raw, "未找到砚舟拆书项目");
  const table = record(JSON.parse(new TextDecoder().decode(raw)));
  valid(
    table.db === db && table.store === "kv" && Array.isArray(table.records),
    "拆书库不匹配",
  );
  const contents = new Map<number, ReturnType<typeof record>>();
  const projects: ReturnType<typeof record>[] = [];
  for (const entry of table.records) {
    const row = record(entry);
    if (typeof row.key !== "string") continue;
    if (row.key.startsWith("project:")) {
      const p = record(row.value);
      checkId(p.id);
      valid(row.key === "project:" + p.id, "项目编号不匹配");
      if (
        p.visibility !== "conversation" &&
        !(Array.isArray(p.chapters) && p.chapters.length === 0)
      )
        projects.push(p);
    } else if (row.key.startsWith("content:")) {
      const c = record(row.value);
      checkId(c.chapterId);
      valid(row.key === "content:" + c.chapterId, "章节编号不匹配");
      contents.set(c.chapterId, c);
    }
  }
  valid(projects.length, "没有可读取的拆书项目");
  return projects.map((p) => {
    valid(
      typeof p.title === "string" &&
        Array.isArray(p.chapters) &&
        p.chapters.length,
      "拆书目录异常",
    );
    const b = book(1);
    b.name = p.title;
    if (full && p.inkboatJournal) {
      const extras = record(p.inkboatJournal);
      for (const field of [
        "notes",
        "jot",
        "cards",
        "profile",
        "volumeNames",
      ] as const)
        if (extras[field] !== undefined)
          Object.assign(b, { [field]: extras[field] });
    }
    b.studySource = true;
    const date = (v: unknown) =>
      typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : "";
    const list = (v: unknown) =>
      Array.isArray(v)
        ? v.filter((s): s is string => typeof s === "string")
        : [];
    checkId(p.id);
    b.studyProject = {
      id: p.id,
      ...(Array.isArray(p.importNotes)?{importNotes:list(p.importNotes)}:{}),
      ...(p.parserVersion !== 2 ? {legacyParser:true as const} : {}),
      ...(typeof p.repairNote==="string" ? {repairNote:p.repairNote} : {}),
      ...(full && typeof p.inkboatRepairHistory==="string" ? {repairHistory:p.inkboatRepairHistory} : {}),
      author: typeof p.author === "string" ? p.author : "",
      mood: typeof p.mood === "string" ? p.mood : "",
      names: list(p.characterNames),
      tags: list(p.tags),
      created: date(p.createTime),
      updated: date(p.updateTime),
    };
    verifyStudyProject(b.studyProject);
    const updated = Date.parse(
      b.studyProject.updated || b.studyProject.created,
    );
    if (p.inkboatNotes !== undefined) {
      verifyNotes(p.inkboatNotes as Project["studyNotes"], bookFields);
      b.studyNotes = p.inkboatNotes as Project["studyNotes"];
    }
    if (
      typeof p.inkboatIndex === "number" &&
      Number.isInteger(p.inkboatIndex) &&
      p.inkboatIndex >= 0 &&
      p.inkboatIndex < p.chapters.length
    )
      b.index = p.inkboatIndex;
    const order = new Set<number>();
    const entries = p.chapters
      .map((value) => {
        const c = record(value),
          n = c.sortNo;
        valid(
          typeof n === "number" &&
            Number.isSafeInteger(n) &&
            n > 0 &&
            !order.has(n),
          "拆书章节排序异常",
        );
        order.add(n);
        return { c, n };
      })
      .sort((a, b) => a.n - b.n);
    b.chapters = entries.map(({ c }, i) => {
      checkId(c.id);
      const item = contents.get(c.id);
      valid(
        item && item.projectId === p.id,
        "拆书章节缺失、重复或属于其他项目",
      );
      contents.delete(c.id);
      const lines = item.paragraphs;
      valid(
        typeof c.title === "string" &&
          Array.isArray(lines) &&
          lines.every(
            (x) => typeof x === "string" && x.trim() && !/[\r\n]/.test(x),
          ),
        "拆书段落异常",
      );
      const result = chapter(i + 1);
      result.title = c.title;
      result.studyChapterId = c.id;
      if (item.inkboatNotes !== undefined || item.inkboatPace !== undefined) {
        verifyNotes(
          item.inkboatNotes as Project["studyNotes"],
          chapterFields,
          item.inkboatPace as number | undefined,
        );
        result.studyNotes = item.inkboatNotes as Project["studyNotes"];
        result.pace = item.inkboatPace as number | undefined;
      }
      if (
        Array.isArray(item.inkboatHistory) &&
        item.inkboatHistory.every((t) => typeof t === "string")
      )
        result.history = item.inkboatHistory;
      const bodyMatches =
        typeof item.inkboatBody === "string" &&
        JSON.stringify(paragraphs(item.inkboatBody)) === JSON.stringify(lines);
      if (full && item.inkboatVersions && bodyMatches) {
        const extra = record(item.inkboatVersions);
        for (const field of [
          "versionBase",
          "versionMeta",
          "formats",
          "formatted",
          "rich",
          "edited",
          "saved",
          "bookmark",
          "listen",
          "listened",
        ] as const)
          if (extra[field] !== undefined)
            Object.assign(result, { [field]: extra[field] });
      }
      result.body = lines.join("\n");
      if (typeof item.inkboatVolume === "string")
        result.volume = item.inkboatVolume;
      if (bodyMatches) result.body = item.inkboatBody as string;
      restoreGeneratedCard(result,item.inkboatAgentCard);
      if (
        lines.length &&
        (c.status === "processing" || c.status === "failed")
      ) {
        result.studyWork = {
          key: studyHash(
            JSON.stringify({ 章题: result.title, 正文: result.body }),
          ),
          state:
            c.status === "processing" || item.inkboatFailure === "pending"
              ? "pending"
              : item.inkboatFailure === "invalid"
                ? "invalid"
                : "unavailable",
        };
      }
      const retained =
        c.status === "failed" &&
        item.analysis &&
        typeof item.inkboatFailure === "string" &&
        ["invalid", "pending", "unavailable"].includes(item.inkboatFailure);
      if ((c.status === "done" || retained) && lines.length) {
        const analysis = parseChapter(
          item.analysis,
          lines.length,
          item.paragraphInsightIds,
        );
        result.studyId = i + 1;
        const r = imported(
          "拆解",
          studyHash(JSON.stringify({ 章题: result.title, 正文: result.body })),
          analysis,
        );
        r.studyId = result.studyId;
        b.runs.push(r);
      }
      return result;
    });
    restoreFingerprint(b, p, studyHash);
    const plan = studyPlan(b, studyHash);
    // Deleting a chapter in the reference implementation can leave gaps in sortNo, while
    // citations in the previous book report still use the earlier numbers.
    if (
      p.report &&
      (!plan.covered.length || entries.some(({ n }, i) => n !== i + 1))
    ) {
      warn?.(
        "《" +
          b.name +
          "》章号不连续或无可用章节卡，未带入旧全书报告。请保留原包，补齐后重新汇总。",
      );
    } else if (p.report) {
      try {
        const report = parseReport(p.report, plan.covered);
        b.runs.unshift(imported("全书报告", plan.structuredKey, report));
      } catch (error) {
        // A legacy interrupted project may still cite a now-missing card.
        // Keep its readable chapters without attaching a stale report.
        if (plan.covered.length === plan.count) throw error;
        warn?.(
          "《" + b.name + "》章节卡未齐且报告内容无效，未带入旧全书报告。",
        );
      }
    }
    if (Number.isFinite(updated)) for (const run of b.runs) run.time = updated;
    return b;
  });
}
type Entry = { key: string; value: any };
type Files = Record<string, Uint8Array>;
export function encodeStudies(records: Entry[]) {
  return new TextEncoder().encode(
    JSON.stringify({ db, store: "kv", keyPath: null, records }),
  );
}
export function projectRows(b: Project, complete = false, allocate = nextId) {
  valid(complete || b.chapters.length, "当前作品没有章节");
  const meta = b.studyProject;
  const projectId = meta?.id ?? allocate(),
    time = new Date().toISOString();
  const plan = studyPlan(b, studyHash);
  const byNo = new Map(plan.items.map((row) => [row.number, row]));
  const records: Entry[] = [];
  const names = new Set<string>(meta?.names ?? []);
  let total = 0,
    done = 0,
    failed = 0;
  const chapters = b.chapters.map((c, i) => {
    const id = c.studyChapterId ?? allocate(),
      lines = paragraphs(c.body),
      row = byNo.get(i + 1),
      analysis = row?.analysis ?? row?.retained ?? null,
      failure = checkpointState(c, row?.key);
    const paragraphInsightIds = lines.map(() => null as number | null);
    if (analysis) {
      if (!failure) done++;
      for (const node of analysis.outline) {
        if (node.startPara && node.endPara)
          for (let j = node.startPara - 1; j < node.endPara; j++)
            paragraphInsightIds[j] ??= node.id;
      }
      for (const r of analysis.relations) {
        if (r.from) names.add(r.from);
        if (r.to) names.add(r.to);
      }
    }
    if (failure) failed++;
    records.push({
      key: "content:" + id,
      value: {
        chapterId: id,
        projectId,
        paragraphs: lines,
        paragraphInsightIds,
        analysis,
        ...(complete
          ? {
              inkboatNotes: c.studyNotes,
              inkboatPace: c.pace,
              inkboatHistory: c.history,
              inkboatVersions: {
                versionBase: c.versionBase,
                versionMeta: c.versionMeta,
                formats: c.formats,
                formatted: c.formatted,
                rich: c.rich,
                edited: c.edited,
                saved: c.saved,
                bookmark: c.bookmark,
                listen: c.listen,
                listened: c.listened,
              },
            }
          : {}),
        ...(failure ? { inkboatFailure: failure } : {}),
        inkboatVolume: c.volume,
        inkboatBody: c.body,
        inkboatAgentCard: generatedCard(c),
      },
    });
    const wordCount = studyWords(c.body);
    total += wordCount;
    return {
      id,
      title: c.title,
      wordCount,
      status: failure ? "failed" : analysis ? "done" : "wait",
      ...(failure ? { errorMessage: "上次拆解未完成，可重试" } : {}),
      sortNo: i + 1,
    };
  });
  const modified = b.runs.reduce(
    (time, r) => (r.study ? Math.max(time, r.time) : time),
    Date.parse(meta?.updated ?? "") || 0,
  );
  const latest = b.chapters.reduce(
    (time, c) => Math.max(time, c.edited ?? 0),
    modified,
  );
  const project = {
    id: projectId,
    title: b.name,
    importNotes: meta?.importNotes,
    parserVersion: meta?.legacyParser ? 1 : 2,
    repairNote: meta?.repairNote,
    ...(complete ? {inkboatRepairHistory:meta?.repairHistory} : {}),
    author: meta?.author ?? "",
    tags: meta?.tags ?? [],
    mood: meta?.mood ?? "",
    ...(complete
      ? {
          inkboatNotes: b.studyNotes,
          inkboatIndex: b.index,
          inkboatJournal: {
            notes: b.notes,
            jot: b.jot,
            cards: b.cards,
            profile: b.profile,
            volumeNames: b.volumeNames,
          },
        }
      : {}),
    characterCount: names.size,
    characterNames: [...names],
    wordCount: total,
    chapterCount: chapters.length,
    chapters,
    progress: chapters.length ? Math.round((done * 100) / chapters.length) : 0,
    status:
      chapters.length && done === chapters.length
        ? "done"
        : failed
          ? "failed"
          : "wait",
    updateTime:
      latest && Number.isFinite(new Date(latest).getTime())
        ? new Date(latest).toISOString()
        : time,
    createTime: meta?.created || time,
    visibility: "workbench",
    report: plan.workbenchReview ?? null,
  };
  writeFingerprint(b, project, studyHash);
  records.unshift({ key: "project:" + projectId, value: project });
  return records;
}
function entries(bytes: Uint8Array): Entry[] {
  const table = JSON.parse(new TextDecoder().decode(bytes));
  valid(
    table?.db === db && table.store === "kv" && Array.isArray(table.records),
    "拆书库不匹配",
  );
  return table.records;
}
const visibleProject = (r: Entry) =>
  String(r.key).startsWith("project:") &&
  r.value?.visibility !== "conversation";
const publicProject = (r: Entry) =>
  visibleProject(r) &&
  !(Array.isArray(r.value?.chapters) && r.value.chapters.length === 0);
export function restoreStudies(files: Files, index=paceArchive(files)) {
  const warnings: string[] = [];
  const raw = files[studyFile];
  if (!raw) return { projects: [], warnings };
  const records = entries(raw);
  const hidden = records.filter(
    (r) => String(r.key).startsWith("project:") && !visibleProject(r),
  ).length;
  if (hidden) warnings.push(hidden + " 个会话专用拆书项目仅保留在来源包。");
  const empty = records.filter(
    (r) => visibleProject(r) && !publicProject(r),
  ).length;
  if (empty) warnings.push(empty + " 个无章节的拆书项目仅保留在来源包。");
  if (!records.some(publicProject)) return { projects: [], warnings };
  const projects = readStudyTable(raw, (w) => warnings.push(w), true);
  index.study(projects);
  const retry = projects.reduce(
    (n, b) => n + b.chapters.filter((c) => c.studyWork).length,
    0,
  );
  if (retry) warnings.push(retry + " 章拆解失败或中断，可在工作台重试。");
  return { projects, warnings };
}

function allocator(reserved: Set<string>) {
  return () => {
    let id = nextId();
    while (reserved.has("project:" + id) || reserved.has("content:" + id))
      id = nextId();
    reserved.add("content:" + id);
    return id;
  };
}
// Only replace visible projects. Session-only entries and unrecognized keys
// stay in their original namespace and never appear in the workbench.
export function writeStudies(files: Files, projects: Project[]) {
  const raw = files[studyFile];
  if (!raw && !projects.length) return;
  const old = raw ? entries(raw) : [];
  const visible = new Set(old.filter(publicProject).map((r) => r.value.id));
  if (!projects.length && !visible.size) return;
  const {retained,snapshots}=preserveRepairs(files,old,projects);
  const records = old.filter(
    (r) =>
      !publicProject(r) &&
      !(
        String(r.key).startsWith("content:") && visible.has(r.value?.projectId) && !retained.has(r.key)
      ),
  );
  records.push(...snapshots);
  const byKey = new Map(old.map((r) => [r.key, r.value]));
  const occupied = new Set(records.map((r) => r.key));
  const reserved = new Set(old.map((r) => r.key));
  for (const b of projects) {
    if (b.studyProject) reserved.add("project:" + b.studyProject.id);
    for (const c of b.chapters)
      if (c.studyChapterId) reserved.add("content:" + c.studyChapterId);
  }
  const allocate = allocator(reserved);
  for (const b of projects) {
    const group = projectRows(b, true, allocate);
    const project = group[0].value;
    const prior = byKey.get(group[0].key);
    if (prior && visible.has(project.id)) {
      const chapters = new Map<number, any>(
        prior.chapters.map((c: any) => [c.id, c]),
      );
      for (const c of project.chapters) {
        const oldChapter = chapters.get(c.id);
        if (!oldChapter) continue;
        const { errorMessage, ...base } = oldChapter;
        Object.assign(c, { ...base, ...c });
      }
      group[0].value = { ...prior, ...project };
      refreshDirectoryVersion(group[0].value, studyHash);
      for (const entry of group.slice(1)) {
        const before = byKey.get(entry.key);
        const after = entry.value;
        if (!before || before.projectId !== project.id) continue;
        const { coverage, inkboatFailure, ...base } = before;
        entry.value = { ...base, ...after };
        if (
          JSON.stringify(before.paragraphs) === JSON.stringify(after.paragraphs)
        ) {
          if (
            before.analysis &&
            after.analysis &&
            JSON.stringify(
              parseChapter(
                before.analysis,
                before.paragraphs.length,
                before.paragraphInsightIds,
              ),
            ) === JSON.stringify(after.analysis)
          ) {
            if (coverage) entry.value.coverage = coverage;
            entry.value.analysis = before.analysis;
            entry.value.paragraphInsightIds = before.paragraphInsightIds;
          }
        }
      }
    }
    for (const entry of group) {
      valid(!occupied.has(entry.key), "拆书编号冲突，请核对项目来源");
      occupied.add(entry.key);
      records.push(entry);
    }
  }
  writeRecipeDeletions(files,projects);
  files[studyFile] = encodeStudies(records);
}

// The project key is the unit of add-missing. A colliding chapter in a
// different project gets a fresh key together with its catalog reference.
export function mergeStudies(files: Files, source: Files) {
  const incoming = source[studyFile];
  if (!incoming) return;
  restoreStudies(source);
  restoreStudies(files);
  const rows = files[studyFile] ? entries(files[studyFile]) : [];
  const other = entries(incoming);
  const used = new Set(rows.map((r) => r.key));
  const allocate = allocator(new Set([...used, ...other.map((r) => r.key)]));
  const skip = new Set<number>();
  const changed = new Map<number, number>();
  for (const row of other) {
    if (!String(row.key).startsWith("project:")) continue;
    if (used.has(row.key)) {
      skip.add(row.value.id);
      continue;
    }
    const validVersion =
      row.value.fingerprintVersion &&
      validDirectoryVersion(row.value, studyHash);
    let renumbered = false;
    for (const c of row.value.chapters ?? []) {
      if (!used.has("content:" + c.id)) continue;
      const fresh = allocate();
      changed.set(c.id, fresh);
      c.id = fresh;
      renumbered = true;
    }
    if (renumbered && validVersion)
      refreshDirectoryVersion(row.value, studyHash);
  }
  for (const row of other) {
    if (String(row.key).startsWith("content:")) {
      if (skip.has(row.value.projectId)) continue;
      const fresh = changed.get(row.value.chapterId);
      if (fresh) {
        row.key = "content:" + fresh;
        row.value.chapterId = fresh;
      }
    }
    if (!used.has(row.key)) {
      rows.push(row);
      used.add(row.key);
    }
  }
  files[studyFile] = encodeStudies(rows);
}
