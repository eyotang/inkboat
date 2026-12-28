// Adapted from the reference implementation 2.1.3, types/writing-resource and agent-pi/writing-resources (AGPL-3.0).
import type { Card } from "./cards.ts";
/** 写作资源与验证记录；公共推荐状态只能由管理界面的人工操作改变。 */
export type WritingResourceKind = "technique" | "case" | "style" | "market";
export type WritingResourceStatus =
  | "pending_review"
  | "pending_validation"
  | "recommended"
  | "not_recommended";
export interface WritingResourceInput {
  title: string;
  kind: WritingResourceKind;
  problem: string;
  conditions: string[];
  exclusions: string[];
  tags: string[];
  aliases: string[];
  context: string;
  content: string;
  explanation: string;
  source: {
    title: string;
    url: string;
    locator: string;
    version: string;
    date: string;
    rights: "original" | "licensed" | "link_only";
    rightsNote: string;
  };
  scope: "public" | "author" | "book";
  bookId: string;
}
export interface ResourceEvaluation {
  id: string;
  materialVersion: number;
  reviewer: string;
  model: string;
  task: string;
  scope: string;
  conclusion: "supports" | "mixed" | "unsupported";
  hasFactIssues: boolean;
  notes: string;
  outputRefs: string[];
  at: number;
}
export interface WritingResource extends WritingResourceInput {
  id: string;
  version: number;
  /** 内容变更递增；仅修改核对/验证状态不改变材料版本。 */
  materialVersion: number;
  owner: string;
  enabled: boolean;
  status: WritingResourceStatus;
  review: {
    reviewer: string;
    notes: string;
    at: number;
    materialVersion: number;
  } | null;
  evaluations: ResourceEvaluation[];
  createdAt: number;
  updatedAt: number;
}
export interface WritingResourceRecord {
  type: "resource";
  id: string;
  current: WritingResource;
  history: WritingResource[];
  binding?: string;
}
const kinds = new Set(["technique", "case", "style", "market"]);
const statuses = new Set([
  "pending_review",
  "pending_validation",
  "recommended",
  "not_recommended",
]);
const fail = (message: string): never => {
  throw new Error(message);
};
const str = (
  value: unknown,
  label: string,
  max: number,
  required = false,
): string => {
  if (typeof value !== "string") return fail(`${label}须为文字`);
  const text = value.trim();
  if ((required && !text) || text.length > max)
    return fail(`${label}${required ? "不能为空且" : ""}不能超过 ${max} 字`);
  return text;
};
const list = (value: unknown, label: string) => {
  if (!Array.isArray(value) || value.length > 40)
    return fail(`${label}须为不超过 40 项的列表`);
  return [...new Set(value.map((item) => str(item, label, 500, true)))];
};
/** 只接受资料字段，不能从导入包带入“人工已验证”状态。 */
export function normalizeResourceInput(raw: unknown): WritingResourceInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return fail("资源格式无效");
  const r = raw as WritingResourceInput;
  if (!kinds.has(r.kind) || !["public", "author", "book"].includes(r.scope))
    return fail("资源类别或范围无效");
  if (
    !r.source ||
    !["original", "licensed", "link_only"].includes(r.source.rights)
  )
    return fail("请说明材料来源与使用范围");
  const url = str(r.source.url, "来源链接", 2000);
  if (url && !/^https?:\/\//i.test(url))
    return fail("来源链接仅支持 http/https");
  const content = str(r.content, "完整样本", 100000);
  if (r.source.rights === "link_only" && content)
    return fail("仅链接材料不能导入原文。请保留链接和自行整理的说明");
  const explanation = str(r.explanation, "方法说明", 12000);
  if (!content && !explanation) return fail("请填写样本或自行整理的说明");
  const bookId = r.scope === "book" ? str(r.bookId, "作品", 80, true) : "";
  return {
    title: str(r.title, "名称", 120, true),
    kind: r.kind,
    problem: str(r.problem, "解决的问题", 1000, true),
    conditions: list(r.conditions, "适用条件"),
    exclusions: list(r.exclusions, "不适用条件"),
    tags: list(r.tags, "标签"),
    aliases: list(r.aliases, "同义表达"),
    context: str(r.context, "必要前情和后果", 12000),
    content,
    explanation,
    source: {
      title: str(r.source.title, "出处", 300, true),
      url,
      locator: str(r.source.locator, "原文位置", 1000),
      version: str(r.source.version, "来源版本", 200),
      date: str(r.source.date, "来源日期", 80),
      rights: r.source.rights,
      rightsNote: str(r.source.rightsNote, "使用范围说明", 2000, true),
    },
    scope: r.scope,
    bookId,
  };
}
export function canRecommendResource(current: WritingResource) {
  const evaluation = current.evaluations[current.evaluations.length - 1];
  return (
    !!current.review &&
    current.review.materialVersion === current.materialVersion &&
    !!evaluation &&
    evaluation.materialVersion === current.materialVersion &&
    evaluation.conclusion === "supports" &&
    !evaluation.hasFactIssues
  );
}
export const resourceFormat = "inkboat-writing-resources-v1";
export const kindLabels = {
  technique: "写作技巧",
  case: "叙事案例",
  style: "文风样本",
  market: "市场资料",
};
export const scopeLabels = {
  author: "作者私有",
  book: "仅所选作品",
  public: "公共候选资源",
};
export const rightsLabels = {
  original: "原创示例",
  licensed: "授权材料",
  link_only: "仅链接与自行整理的说明",
};
export const statusLabels = {
  pending_review: "待核对",
  pending_validation: "待验证",
  recommended: "可推荐",
  not_recommended: "暂不推荐",
};
export const conclusionLabels = {
  supports: "支持在此范围使用",
  mixed: "无明显改善或意见不一致",
  unsupported: "不支持此用法",
};
export const emptyResource = (): WritingResourceInput => ({
  title: "",
  kind: "case",
  problem: "",
  conditions: [],
  exclusions: [],
  tags: [],
  aliases: [],
  context: "",
  content: "",
  explanation: "",
  scope: "author",
  bookId: "",
  source: {
    title: "",
    url: "",
    locator: "",
    version: "",
    date: "",
    rights: "original",
    rightsNote: "",
  },
});
export type EvaluationInput = Omit<
  ResourceEvaluation,
  "id" | "materialVersion" | "at"
>;
export const emptyEvaluation = (): EvaluationInput => ({
  reviewer: "",
  model: "",
  task: "",
  scope: "",
  conclusion: "mixed",
  hasFactIssues: false,
  notes: "",
  outputRefs: [],
});
type Owner = { localBookId: number; resourceScopeId?: string };
const idPattern = /^[a-zA-Z0-9._:-]{1,120}$/;
export function accessibleResource(
  record: WritingResourceRecord,
  owner: Owner,
) {
  const r = record.current;
  return (
    r.enabled &&
    r.status !== "not_recommended" &&
    (r.scope !== "public" ||
      (r.status === "recommended" && canRecommendResource(r))) &&
    (r.scope !== "book" ||
      (!!record.binding &&
        record.binding === owner.resourceScopeId &&
        r.bookId === String(owner.localBookId)))
  );
}
export function resourceCard(r: WritingResource): Card {
  const fields = [
    ["要解决的问题", r.problem],
    ["适用条件", r.conditions.join("、")],
    ["不适用情况", r.exclusions.join("、")],
    ["必要前情与后果", r.context],
    ["完整样本", r.content],
    ["方法说明与依据", r.explanation],
    [
      "出处",
      [r.source.title, r.source.locator, r.source.version]
        .filter(Boolean)
        .join(" · "),
    ],
    ["使用范围说明", r.source.rightsNote],
  ];
  return {
    kind: "参考",
    title: r.title,
    removed: false,
    content: [
      kindLabels[r.kind] + " · 第 " + r.version + " 版",
      ...fields
        .filter(([, v]) => !!v)
        .map(([key, value]) => key + "\n" + value),
    ].join("\n"),
  };
}
export function matchesResource(r: WritingResource, term: string) {
  return [r.title, r.problem, ...r.tags, ...r.aliases, r.content, r.explanation, r.context, r.source.title, r.source.locator, ...r.conditions, ...r.exclusions].some((s) =>
    s.toLowerCase().includes(term.trim().toLowerCase()),
  );
}
export function saveMaterial(
  raw: unknown,
  prior?: WritingResourceRecord,
  binding?: string,
  id: string = crypto.randomUUID(),
): WritingResourceRecord {
  const input = normalizeResourceInput(raw),
    prev = prior?.current;
  if (input.scope === "book" && !binding) throw Error("请选择所属作品");
  const now = Date.now();
  const current: WritingResource = {
    ...input,
    id: prev?.id ?? id,
    owner: "guest",
    enabled: prev?.enabled ?? true,
    status: "pending_review",
    review: null,
    evaluations: [],
    version: (prev?.version ?? 0) + 1,
    materialVersion: (prev?.materialVersion ?? 0) + 1,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  return {
    id: current.id,
    type: "resource",
    binding: input.scope === "book" ? binding : undefined,
    current,
    history: prior ? [...prior.history, prior.current] : [],
  };
}
function checkedEvaluation(input: EvaluationInput): EvaluationInput {
  if (
    !Object.hasOwn(conclusionLabels, input.conclusion) ||
    typeof input.hasFactIssues !== "boolean"
  )
    throw Error("验证结论无效");
  const outputRefs = list(input.outputRefs, "原始输出位置");
  if (!outputRefs.length) throw Error("请保留原始输出位置，不能仅填写结论");
  return {
    reviewer: str(input.reviewer, "评价人", 100, true),
    model: str(input.model, "模型与设置", 300, true),
    task: str(input.task, "测试任务与输入", 2000, true),
    scope: str(input.scope, "验证支持的范围", 1000, true),
    conclusion: input.conclusion,
    hasFactIssues: input.hasFactIssues,
    notes: str(input.notes, "比较理由", 6000, true),
    outputRefs,
  };
}
export type ResourceAction =
  | { type: "enable" }
  | { type: "recommend" | "withhold" }
  | { type: "review"; reviewer: string; notes: string }
  | { type: "test"; input: EvaluationInput };
export function reviseResource(
  prior: WritingResourceRecord,
  op: ResourceAction,
) {
  const now = Date.now(),
    r = {
      ...prior.current,
      version: prior.current.version + 1,
      updatedAt: now,
    };
  switch (op.type) {
    case "review":
      r.review = {
        reviewer: str(op.reviewer, "核对人", 100, true),
        notes: str(op.notes, "核对依据与结论", 4000, true),
        at: now,
        materialVersion: r.materialVersion,
      };
      r.status = "pending_validation";
      break;
    case "test":
      if (!r.review) throw Error("请先核对原文和解释，再记录效果验证");
      r.evaluations = [
        ...r.evaluations,
        {
          ...checkedEvaluation(op.input),
          id: crypto.randomUUID(),
          materialVersion: r.materialVersion,
          at: now,
        },
      ];
      r.status = "pending_validation";
      break;
    case "recommend":
      if (!canRecommendResource(r))
        throw Error("请先完成人工核对和支持该用法的效果验证");
      r.status = "recommended";
      break;
    case "withhold":
      r.status = "not_recommended";
      break;
    case "enable":
      r.enabled = !r.enabled;
      break;
  }
  return { ...prior, current: r, history: [...prior.history, prior.current] };
}
export function readResourceStore(raw: string | null): WritingResourceRecord[] {
  if (raw === null) return [];
  const records: WritingResourceRecord[] = JSON.parse(raw);
  if (!Array.isArray(records)) throw Error();
  const ids = new Set<string>();
  for (const rec of records) {
    if (
      rec?.type !== "resource" ||
      typeof rec.id !== "string" ||
      !idPattern.test(rec.id) ||
      ids.has(rec.id) ||
      !Array.isArray(rec.history) ||
      !rec.current
    )
      throw Error();
    ids.add(rec.id);
    if (rec.current.scope === "book" && typeof rec.binding !== "string")
      throw Error();
    for (const [i, r] of [...rec.history, rec.current].entries()) {
      normalizeResourceInput(r);
      if (
        r.owner !== "guest" ||
        r.id !== rec.id ||
        r.version !== i + 1 ||
        !Number.isSafeInteger(r.materialVersion) ||
        r.materialVersion < 1 ||
        r.materialVersion > r.version ||
        typeof r.enabled !== "boolean" ||
        !statuses.has(r.status) ||
        !Number.isFinite(r.createdAt) ||
        !Number.isFinite(r.updatedAt) ||
        !Array.isArray(r.evaluations)
      )
        throw Error();
      if (r.review !== null) {
        str(r.review.reviewer, "核对人", 100, true);
        str(r.review.notes, "核对依据", 4000, true);
        if (r.review.materialVersion !== r.materialVersion) throw Error();
      }
      for (const ev of r.evaluations) {
        checkedEvaluation(ev);
        if (ev.materialVersion !== r.materialVersion || !r.review)
          throw Error();
      }
      if (r.status === "recommended" && !canRecommendResource(r)) throw Error();
    }
  }
  return records;
}
export function parseResourcePacket(raw: unknown, bookId: string) {
  const packet = raw as { format?: string; resources?: WritingResource[] };
  if (
    (packet?.format !== resourceFormat &&
      !(typeof packet?.format === "string" && /^[a-z]+-writing-resources-v1$/.test(packet.format))) ||
    !Array.isArray(packet.resources) ||
    packet.resources.length > 200
  )
    throw Error("资源包格式无效或超过 200 条");
  return packet.resources.map((row) => ({
    input: normalizeResourceInput({
      ...row,
      bookId: row?.scope === "book" ? bookId : "",
    }),
    id:
      typeof row?.id === "string" && idPattern.test(row.id)
        ? row.id
        : crypto.randomUUID(),
  }));
}
export function resourcePacket(records: WritingResourceRecord[]) {
  return JSON.stringify(
    { format: resourceFormat, resources: records.map((row) => row.current) },
    null,
    2,
  );
}
