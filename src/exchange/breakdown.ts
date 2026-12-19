import { digest, pack, unpack } from "./archive.ts";
import { book, chapter } from "../core/library.ts";
import { studyPlan } from "../core/report.ts";
import { paragraphs, parseChapter, parseReport } from "../core/analysis.ts";
import type { Run } from "../core/writing.ts";

const key = "idb/breakdown.json",
  db = "ew-local-breakdown";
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
export function readProjects(
  bytes: Uint8Array,
  warn?: (message: string) => void,
) {
  const raw = unpack(bytes).files[key];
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
      result.body = lines.join("\n");
      if (typeof item.inkboatVolume === "string")
        result.volume = item.inkboatVolume;
      if (
        typeof item.inkboatBody === "string" &&
        JSON.stringify(paragraphs(item.inkboatBody)) === JSON.stringify(lines)
      )
        result.body = item.inkboatBody;
      if (c.status === "done" && lines.length) {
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
    const plan = studyPlan(b, studyHash);
    // Deleting a chapter in inkboat can leave gaps in sortNo, while
    // citations in the previous book report still use the earlier numbers.
    if (
      p.report &&
      (!plan.count || plan.left || entries.some(({ n }, i) => n !== i + 1))
    ) {
      warn?.(
        "《" +
          b.name +
          "》章号不连续或章节卡未齐，未带入旧全书报告。请保留原包，补齐后重新汇总。",
      );
    } else if (p.report) {
      const report = parseReport(
        p.report,
        plan.items.map((item) => item.number),
      );
      b.runs.unshift(imported("全书报告", plan.structuredKey, report));
    }
    return b;
  });
}
let lastId = 0;
function nextId() {
  lastId = Math.max(Date.now() * 1000, lastId + 1);
  return -lastId;
}
export function projectZip(b: Project) {
  valid(b.chapters.length, "当前作品没有章节");
  const projectId = nextId(),
    time = new Date().toISOString();
  const plan = studyPlan(b, studyHash);
  const byNo = new Map(plan.items.map((row) => [row.number, row.analysis]));
  const records: { key: string; value: unknown }[] = [];
  const names = new Set<string>();
  let total = 0,
    done = 0;
  const chapters = b.chapters.map((c, i) => {
    const id = nextId(),
      lines = paragraphs(c.body),
      analysis = byNo.get(i + 1) ?? null;
    const paragraphInsightIds = lines.map(() => null as number | null);
    if (analysis) {
      done++;
      for (const node of analysis.outline) {
        if (node.startPara && node.endPara)
          for (let j = node.startPara - 1; j < node.endPara; j++)
            paragraphInsightIds[j] ??= node.id;
      }
      for (const r of analysis.relations) {
        names.add(r.from);
        names.add(r.to);
      }
    }
    records.push({
      key: "content:" + id,
      value: {
        chapterId: id,
        projectId,
        paragraphs: lines,
        paragraphInsightIds,
        analysis,
        inkboatVolume: c.volume,
        inkboatBody: c.body,
      },
    });
    const wordCount = c.body.replace(/\s/g, "").length;
    total += wordCount;
    return {
      id,
      title: c.title,
      wordCount,
      status: analysis ? "done" : "wait",
      sortNo: i + 1,
    };
  });
  const project = {
    id: projectId,
    title: b.name,
    author: "",
    tags: [],
    mood: "",
    characterCount: names.size,
    characterNames: [...names],
    wordCount: total,
    chapterCount: chapters.length,
    chapters,
    progress: Math.round((done * 100) / chapters.length),
    status: done === chapters.length ? "done" : "wait",
    updateTime: time,
    createTime: time,
    visibility: "workbench",
    report: plan.items.every((item) => item.analysis)
      ? (plan.review ?? null)
      : null,
  };
  records.unshift({ key: "project:" + projectId, value: project });
  const files = {
    [key]: new TextEncoder().encode(
      JSON.stringify({ db, store: "kv", keyPath: null, records }),
    ),
  };
  return pack({
    files,
    meta: {},
    lib: { groups: [], books: [], volumes: [], chapters: [] },
    w: { chapters: [], versions: [], settings: [] },
    settings: {},
    fonts: [],
  });
}
