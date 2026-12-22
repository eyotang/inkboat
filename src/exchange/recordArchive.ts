import {
  maxRecords,
  numberInvocations,
  readInvocations,
  recordMetadata,
  type Invocation,
} from "../core/records.ts";

export const recordFile = "idb/ai-records.json";
type Files = Record<string, Uint8Array>;
type Row = Record<string, any>;
const schema = { db: "ew-local-ai-records", store: "records", keyPath: "id" };
const statuses = { 0: "失败", 1: "成功", 3: "已取消" } as const;
export function readRecordTable(table: Row) {
  if (
    table?.db !== schema.db ||
    table.store !== schema.store ||
    table.keyPath !== "id" ||
    !Array.isArray(table.records)
  )
    throw Error("AI 调用记录表结构无效");
  // Validate IDs before trimming so a malformed old row cannot shadow a current one.
  const ids = new Set<number>();
  const rows: Invocation[] = table.records.map(({ key, value: r }: Row) => {
    if (
      !r ||
      key !== r.id ||
      !Number.isSafeInteger(key) ||
      !key ||
      ids.has(key) ||
      !["text", "image"].includes(r.recordType) ||
      ![0, 1, 3].includes(r.status) ||
      typeof r.createTime !== "string" ||
      !Number.isFinite(Date.parse(r.createTime)) ||
      ![r.inputTokens, r.outputTokens, r.duration].every(
        (x) => Number.isSafeInteger(x) && x >= 0,
      ) ||
      ![
        r.scene,
        r.sceneLabel,
        r.modelName,
        r.modelCode,
        r.input,
        r.output,
      ].every((x) => typeof x === "string")
    )
      throw Error("AI 调用记录内容无效");
    ids.add(key);
    const usage = r.usageSource;
    if (
      (usage !== undefined &&
        !["estimated", "reported", "unavailable"].includes(usage)) ||
      r.scene.length > 150 ||
      r.modelCode.length > 150
    )
      throw Error("AI 调用记录字段无效");
    return recordMetadata({
      task: r.sceneLabel || r.scene || "AI 记录",
      model: r.modelName || r.modelCode,
      book: "",
      bookId: 0,
      image: r.recordType === "image",
      start: Date.parse(r.createTime),
      duration: r.duration,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      status: statuses[r.status as 0 | 1 | 3],
      estimated: usage === "estimated",
      ledger: {
        id: key,
        archiveTime: true,
        scene: r.scene,
        modelCode: r.modelCode,
        usage,
        ...(r.input || r.output
          ? { text: { input: r.input, output: r.output } }
          : {}),
      },
    });
  });
  rows.sort((a, b) => b.start - a.start);
  return {
    rows: rows.slice(0, maxRecords),
    trimmed: Math.max(0, rows.length - maxRecords),
  };
}
export function readRecordArchive(files: Files) {
  const bytes = files[recordFile];
  if (!bytes) return;
  const table = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(table?.records)) throw Error("AI 调用记录表结构无效");
  // Legacy desktop namespaces can contain unrelated, untyped entries.
  // Never reinterpret these as an instruction to clear the local ledger.
  const records = table.records.filter(
    (entry: Row) => entry.value?.recordType != null,
  );
  const skipped = table.records.length - records.length;
  return { ...readRecordTable({ ...table, records }), skipped };
}
export function writeRecordArchive(files: Files, rows: Invocation[]) {
  const clean = readInvocations(
    JSON.stringify(
      rows.filter((r) => r.status !== "生成中").map(recordMetadata),
    ),
  );
  const records = numberInvocations(clean).map((r) => {
    const { id, scene, modelCode, usage, text } = r.ledger!;
    return {
      key: id,
      value: {
        id,
        scene,
        sceneLabel: r.task,
        modelName: r.model,
        modelCode,
        recordType: r.image ? "image" : "text",
        status: r.status === "已取消" ? 3 : r.status === "成功" ? 1 : 0,
        createTime: new Date(r.start).toISOString(),
        duration: r.duration,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        ...(usage ? { usageSource: usage } : {}),
        input: text?.input ?? "",
        output: text?.output ?? "",
      },
    };
  });
  files[recordFile] = new TextEncoder().encode(
    JSON.stringify({ ...schema, records }),
  );
}
