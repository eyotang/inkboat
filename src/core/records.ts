export const statuses = ["生成中", "成功", "失败", "已取消"] as const;
export type RecordStatus = (typeof statuses)[number];
export type Invocation = {
  book: string;
  bookId: number;
  task: string;
  model: string;
  start: number;
  duration: number;
  status: RecordStatus;
  inputTokens: number;
  outputTokens: number;
  image: boolean;
  estimated?: boolean;
  ledger?: {
    id: number;
    scene: string;
    archiveTime?: boolean;
    modelCode: string;
    usage?: "reported" | "estimated" | "unavailable";
    text?: InvocationPreview;
  };
};
export type InvocationPreview = { input: string; output: string };
export const maxRecords = 1000;
export const recordSizes = [10, 20, 30, 50];
const nonnegative = (n: number) => Number.isSafeInteger(n) && n >= 0;

// Redact the entire line for credentials (including the value following a
// space). Neither authorization headers nor raw provider errors enter the log.
const credential =
  /\b(?:bearer\s+|authorization|x-api-key|api[ _-]?key|access[ _-]?token|password|sk-[a-z0-9_-]{6,})|密钥\s*[:：=]/i;
export function recordText(value: string, limit = 2000) {
  return value
    .slice(0, limit)
    .split(/\r?\n/)
    .map((line) =>
      credential.test(line)
        ? "〔已隐藏凭据〕"
        : line.replace(
            /(?:https?:\/\/|data:[^,\s]+,)[^\s]+/gi,
            "〔已隐藏链接〕",
          ),
    )
    .join("\n")
    .slice(0, limit)
    .replace(/[\ud800-\udbff]$/, "");
}

export function sanitizeLedger(
  data: NonNullable<Invocation["ledger"]>,
  task: string,
) {
  if (
    !data ||
    !Number.isSafeInteger(data.id) ||
    !data.id ||
    ![data.scene, data.modelCode].every(
      (s) => typeof s === "string" && s.length <= 150,
    ) ||
    (data.usage !== undefined &&
      !["reported", "estimated", "unavailable"].includes(data.usage)) ||
    (data.text !== undefined &&
      (!data.text ||
        typeof data.text.input !== "string" ||
        typeof data.text.output !== "string"))
  )
    throw Error("调用记录无效");
  const hidden = /微信|weixin|wechat/i.test(data.scene + " " + task);
  const probe = /连接测试|model.test/i.test(data.scene + " " + task);
  return {
    id: data.id,
    ...(data.archiveTime === true ? { archiveTime: true } : {}),
    scene: recordText(data.scene, 150),
    modelCode: recordText(data.modelCode, 150),
    ...(data.usage ? { usage: data.usage } : {}),
    ...(!hidden && data.text
      ? {
          text: {
            input: recordText(data.text.input),
            output: probe ? "" : recordText(data.text.output),
          },
        }
      : {}),
  };
}

// On both read and write project the device log onto these metadata fields.
// Even a legacy record with unexpected fields must never propagate them.
export function recordMetadata(r: Invocation): Invocation {
  return {
    book: recordText(r.book, 150),
    bookId: r.bookId,
    task: recordText(r.task, 150),
    model: recordText(r.model, 150),
    start: r.start,
    duration: r.duration,
    status: r.status,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    image: r.image,
    ...(r.ledger ? { ledger: sanitizeLedger(r.ledger, r.task) } : {}),
    ...(r.estimated ? { estimated: true } : {}),
  };
}

export function readInvocations(raw: string | null): Invocation[] {
  if (raw === null) return [];
  const rows: Invocation[] = JSON.parse(raw);
  if (
    !Array.isArray(rows) ||
    rows.length > maxRecords ||
    rows.some(
      (r) =>
        !r ||
        typeof r.image !== "boolean" ||
        (r.estimated !== undefined && typeof r.estimated !== "boolean") ||
        !statuses.includes(r.status) ||
        r.status === "生成中" ||
        ![r.start, r.bookId, r.inputTokens, r.outputTokens, r.duration].every(
          nonnegative,
        ) ||
        !Number.isFinite(new Date(r.start).getTime()) ||
        ![r.task, r.book, r.model].every(
          (s) => typeof s === "string" && s.length <= 150,
        ),
    )
  )
    throw Error("调用记录无效");
  const ids = rows.flatMap((r) => (r.ledger ? [r.ledger.id] : []));
  if (new Set(ids).size !== ids.length) throw Error("调用记录无效");
  return rows.map(recordMetadata);
}

export const missingUsage = (r: Invocation) =>
  r.ledger?.usage || r.ledger?.archiveTime
    ? r.ledger.usage === "unavailable"
    : r.status === "成功" && !r.inputTokens && !r.outputTokens;

export function summarizeInvocations(rows: Invocation[]) {
  let success = 0,
    failed = 0,
    unknown = 0,
    input = 0,
    output = 0;
  for (const row of rows) {
    if (row.status === "成功") success++;
    if (missingUsage(row)) unknown++;
    if (row.status === "失败") failed++;
    input += row.inputTokens;
    output += row.outputTokens;
  }
  return { total: rows.length, success, failed, unknown, input, output };
}

const two = (n: number) => String(n).padStart(2, "0");
// Dates in the picker, the elapsed-day shortcuts and the table all refer
// to the same local calendar day, including days with a DST transition.
export function recordDay(d: Date) {
  return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-");
}
export function recordTime(start: number) {
  const d = new Date(start);
  return (
    recordDay(d) +
    " " +
    [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(":")
  );
}
// The reference implementation displays ISO timestamps directly and uses their date prefix
// for both endpoints. Existing InkBoat-only rows use the local calendar.
export function invocationTime(row: Invocation) {
  return row.ledger?.archiveTime
    ? new Date(row.start).toISOString().slice(0, 19).replace("T", " ")
    : recordTime(row.start);
}
export function recordRange(days: number, end = new Date()) {
  const start = new Date(end);
  start.setDate(end.getDate() - days + 1);
  return days > 0 ? [recordDay(start), recordDay(end)] : ["", ""];
}
export function recordDuration(ms: number) {
  return !ms ? "-" : ms < 1000 ? ms + "ms" : (ms / 1000).toFixed(1) + "s";
}

export type RecordQuery = {
  kind?: string;
  status?: string;
  scene?: string;
  sceneCode?: string;
  keyword?: string;
  start?: string;
  end?: string;
  bookId?: number;
};
export function sceneOptions(rows: Invocation[]) {
  const labels = new Map<string, string>();
  for (const r of rows) {
    const code = r.ledger?.scene || r.task;
    if (code && !labels.has(code)) labels.set(code, r.task || code);
  }
  return Array.from(labels, ([value, title]) => ({ value, title })).sort(
    (a, b) => a.title.localeCompare(b.title, "zh-CN"),
  );
}
export function recordScenes(rows: Invocation[]) {
  return [...new Set(rows.map((r) => r.task).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "zh-CN"),
  );
}

export function filterRecords(
  rows: Invocation[],
  query: RecordQuery,
  preview?: (row: Invocation) => InvocationPreview | undefined,
) {
  const keyword = query.keyword?.trim().toLowerCase();
  return rows
    .filter((r) => {
      if (query.bookId !== undefined && query.bookId !== r.bookId) return false;
      if (
        query.kind &&
        query.kind !== "全部类型" &&
        (query.kind === "生图 AI") !== r.image
      )
        return false;
      if (
        query.status &&
        query.status !== "全部状态" &&
        query.status !== r.status
      )
        return false;
      if (query.sceneCode && query.sceneCode !== (r.ledger?.scene || r.task))
        return false;
      if (query.scene && query.scene !== r.task) return false;
      if (query.start || query.end) {
        const day = invocationTime(r).slice(0, 10);
        if (
          (query.start && day < query.start) ||
          (query.end && day > query.end)
        )
          return false;
      }
      if (!keyword) return true;
      const content = preview?.(r) ?? r.ledger?.text;
      return [
        r.task,
        r.model,
        r.ledger?.modelCode,
        r.book,
        content?.input,
        content?.output,
      ].some((s) => s?.toLowerCase().includes(keyword));
    })
    .sort((a, b) => b.start - a.start);
}

export function recordPage(rows: Invocation[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.max(1, Math.min(pages, page));
  return {
    pages,
    current,
    rows: rows.slice((current - 1) * size, current * size),
  };
}

// Assign numbers once, including for pre-migration summaries created in the
// same millisecond. Never derive a different number when the list is pruned.
export function numberInvocations(rows: Invocation[]) {
  const used = new Set(rows.map((r) => r.ledger?.id));
  return rows.map((r) => {
    if (r.ledger) return r;
    let id = -Math.min(Number.MAX_SAFE_INTEGER - 1001, r.start * 1000 + 1);
    while (used.has(id)) id--;
    used.add(id);
    return {
      ...r,
      ledger: {
        id,
        scene: r.task,
        modelCode: r.model,
        ...(r.estimated
          ? { usage: "estimated" as const }
          : missingUsage(r)
            ? { usage: "unavailable" as const }
            : {}),
      },
    };
  });
}
export function mergeInvocations(local: Invocation[], incoming: Invocation[]) {
  const base = numberInvocations(local),
    known = new Set(base.map((r) => r.ledger!.id));
  const added = numberInvocations(incoming).filter(
    (r) => !known.has(r.ledger!.id),
  );
  const rows = [...base, ...added]
    .sort((a, b) => b.start - a.start)
    .slice(0, maxRecords);
  const accepted = rows.filter((r) => !known.has(r.ledger!.id)).length;
  return {
    rows,
    accepted,
    kept: incoming.length - added.length,
    trimmed: base.length + added.length - rows.length,
  };
}
