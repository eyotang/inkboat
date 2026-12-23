// The reference implementation 2.1.3 agent-pi research-tools.ts and pi_breakdown_tasks.rs.
// Only immutable source fingerprints and generated results belong to a job.
import { parseChapter, parseReport, readJSON } from "./analysis.ts";
import {
  taskIdPattern,
  validateAgentMeta,
  type AgentTaskMeta,
} from "./agentTasks.ts";
import { isRemote } from "./providers.ts";

const uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const taskId = new RegExp("^research-" + uuid + "$");
const attachmentId = new RegExp("^" + uuid + "$");
const id = { type: "string", pattern: "^[1-9][0-9]*$" };
const positive = { type: "integer", minimum: 1 };
const range = {
  projectId: id,
  attachmentId: { type: "string", pattern: attachmentId.source },
  chapterIds: { type: "array", items: id, minItems: 1, uniqueItems: true },
  scope: { type: "string", enum: ["all"] },
  fromChapter: positive,
  toChapter: positive,
};
export const breakdownRunFields = { ...range, reanalyze: { type: "boolean" } };
export const distillationFields = {
  ...range,
  skillName: { type: "string", minLength: 1, maxLength: 60 },
  calibration: { type: "integer", minimum: 0, maximum: 5 },
};
export const taskControlFields = {
  taskId: { type: "string", pattern: taskIdPattern },
  action: { type: "string", enum: ["pause", "resume", "cancel"] },
};
export type ResearchKind = "breakdown" | "distillation";
export type ResearchSource =
  | { projectId: number }
  | { attachmentId: string; revision: number };
export type ResearchChapter = {
  number: number;
  title: string;
  key: string;
  words: number;
  lines: number;
  output?: string;
  reused?: boolean;
};
export type ResearchTask = AgentTaskMeta & {
  kind: ResearchKind;
  target: ResearchSource;
  title: string;
  scope: string;
  model: string;
  chapters: ResearchChapter[];
  catalog: string;
  status:
    | "running"
    | "pausing"
    | "paused"
    | "cancelled"
    | "completed"
    | "failed";
  error?: string;
  report?: string;
  skillName?: string;
  calibration?: number;
  promptKey?: string;
  cache?: { key: string; output: string; step?: string }[];
};
type Args = Record<string, unknown>;
const integer = (v: unknown, min = 1): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const text = (v: unknown, max = 100000): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= max && !v.includes("\0");
const identifier = (v: unknown): v is string =>
  typeof v === "string" && integer(Number(v)) && String(Number(v)) === v;
function check(test: unknown, message = "请检查任务范围或参数"): asserts test {
  if (!test) throw Error(message);
}
export function checkResearchModel(model: string) {
  check(
    text(model, 500) &&
      !isRemote(model) &&
      !/[\r\n]|cloud/i.test(model) &&
      model.trim() !== "[v1]",
    "请先选择本机模型，研究任务仅使用本机服务",
  );
}
export function validateResearch(name: string, args: Args) {
  const fields =
    name === "run_breakdown"
      ? breakdownRunFields
      : name === "run_distillation"
        ? distillationFields
        : name === "control_task"
          ? taskControlFields
          : null;
  check(
    fields &&
      args &&
      typeof args === "object" &&
      !Array.isArray(args) &&
      Object.keys(args).every((k) => Object.hasOwn(fields, k)),
  );
  if (name === "control_task") {
    check(
      typeof args.taskId === "string" &&
        new RegExp(taskIdPattern).test(args.taskId) &&
        typeof args.action === "string" &&
        taskControlFields.action.enum.includes(args.action),
      "请指定本会话的任务编号和操作",
    );
    return;
  }
  const {
    projectId,
    attachmentId: aid,
    chapterIds,
    scope,
    fromChapter: from,
    toChapter: to,
    skillName,
    calibration,
    reanalyze,
  } = args;
  check(
    (identifier(projectId) && aid === undefined) ||
      (projectId === undefined &&
        typeof aid === "string" &&
        attachmentId.test(aid)),
    "请选择一个已导入的项目或本会话附件",
  );
  check(
    (scope === "all" &&
      chapterIds === undefined &&
      from === undefined &&
      to === undefined) ||
      (scope === undefined &&
        chapterIds === undefined &&
        integer(to) &&
        (from === undefined || (integer(from) && from <= to))) ||
      (scope === undefined &&
        from === undefined &&
        to === undefined &&
        Array.isArray(chapterIds) &&
        chapterIds.length &&
        chapterIds.every(identifier) &&
        new Set(chapterIds).size === chapterIds.length),
    "请指定全书、起止章号或不重复的章节编号列表",
  );
  check(reanalyze === undefined || typeof reanalyze === "boolean");
  check(
    skillName === undefined ||
      (text(skillName, 60) && !/[/\\\0-\x1f]/.test(skillName)),
    "技能名不能含控制字符或路径",
  );
  check(
    calibration === undefined || (integer(calibration, 0) && calibration <= 5),
    "校准章数应为 0 至 5",
  );
}

export function researchNumbers(args: Args, count: number) {
  const ids = args.chapterIds;
  const numbers = Array.isArray(ids)
    ? ids.map(Number).sort((a, b) => a - b)
    : undefined;
  const start = Number(args.fromChapter ?? 1),
    end = Number(args.toChapter ?? count);
  check(
    count > 0 &&
      end <= count &&
      (!numbers || numbers.every((n) => integer(n) && n <= count)),
    "章节范围超出目录",
  );
  return (
    numbers ?? Array.from({ length: end - start + 1 }, (_, i) => start + i)
  );
}
const stamp = (s: string) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
export function validateResearchTasks(tasks: ResearchTask[] | undefined) {
  if (tasks === undefined) return;
  const bad = "研究任务记录异常";
  const ids = new Set<string>();
  check(Array.isArray(tasks), bad);
  for (const t of tasks) {
    check(
      t &&
        typeof t.id === "string" &&
        taskId.test(t.id) &&
        !ids.has(t.id) &&
        text(t.thread, 200) &&
        ["breakdown", "distillation"].includes(t.kind) &&
        text(t.title) &&
        text(t.scope) &&
        integer(t.created, 0) &&
        stamp(t.catalog) &&
        [
          "running",
          "pausing",
          "paused",
          "failed",
          "cancelled",
          "completed",
        ].includes(t.status) &&
        (t.error === undefined || text(t.error, 1000)) &&
        Array.isArray(t.chapters) &&
        t.chapters.length > 0,
      bad,
    );
    validateAgentMeta(t);
    ids.add(t.id);
    checkResearchModel(t.model);
    const source = t.target;
    check(
      source &&
        typeof source === "object" &&
        ("projectId" in source
          ? integer(source.projectId) && !("attachmentId" in source)
          : typeof source.attachmentId === "string" &&
            attachmentId.test(source.attachmentId) &&
            integer(source.revision, 0)),
      bad,
    );
    const distill = t.kind === "distillation";
    check(t.promptKey === undefined || stamp(t.promptKey), bad);
    if (distill)
      check(
        text(t.skillName, 60) &&
          !/[\s/\\]/.test(t.skillName) &&
          integer(t.calibration, 0) &&
          t.calibration <= 5 &&
          t.calibration < t.chapters.length &&
          (t.chapters.length >= 10 || !t.calibration) &&
          t.report === undefined,
        bad,
      );
    else check(t.skillName === undefined && t.calibration === undefined, bad);
    let previous = 0;
    for (const c of t.chapters) {
      check(
        c &&
          integer(c.number) &&
          c.number > previous &&
          stamp(c.key) &&
          integer(c.words) &&
          integer(c.lines) &&
          typeof c.title === "string" &&
          (c.reused === undefined || (c.reused === true && !!c.output)),
        bad,
      );
      if (c.output !== undefined) {
        check(!distill && text(c.output, 1000000), bad);
        parseChapter(readJSON(c.output), c.lines);
      }
      previous = c.number;
    }
    if (t.cache !== undefined) {
      check(
        Array.isArray(t.cache) &&
          t.cache.every(
            (x) =>
              x &&
              stamp(x.key) &&
              text(x.output, 1000000) &&
              (x.step === undefined ||
                (typeof x.step === "string" &&
                  /^[a-z0-9:_.-]{1,96}$/.test(x.step))),
          ) &&
          new Set(t.cache.map((x) => x.key)).size === t.cache.length,
        bad,
      );
    }
    if (t.report !== undefined) {
      check(
        !distill &&
          t.status === "completed" &&
          text(t.report, 1000000) &&
          t.chapters.every((c) => c.output),
        bad,
      );
      parseReport(
        readJSON(t.report),
        t.chapters.map((c) => c.number),
      );
    }
    if (t.status === "completed" && !distill) check(t.report, bad);
    // Loading a snapshot never grants permission to resume inference.
    if (t.status === "running" || t.status === "pausing") t.status = "paused";
  }
}
