// Adapted from the reference implementation 2.1.3 agent-pi/writing-resources.ts (AGPL-3.0).
import {
  accessibleResource,
  type WritingResource,
  type WritingResourceRecord,
} from "./piResources.ts";

const kinds = ["technique", "case", "style", "market"];
const key = /^[a-zA-Z0-9._:-]{1,120}$/;
const positive = { type: "integer", minimum: 1 };
const short = { type: "string", maxLength: 1000 };
export const searchFields = {
  query: { ...short, minLength: 1 },
  context: { type: "string", maxLength: 2000 },
  constraints: { type: "string", maxLength: 2000 },
  kinds: { type: "array", maxItems: 4, items: { type: "string", enum: kinds } },
  limit: { ...positive, maximum: 5 },
};
export const readFields = {
  id: { type: "string", pattern: key.source },
  version: positive,
  reason: short,
  paragraphFrom: positive,
  paragraphCount: { ...positive, maximum: 40 },
  characterOffset: { type: "integer", minimum: 0 },
  includeExplanation: { type: "boolean" },
};
type Args = Record<string, unknown>;
type Catalog = WritingResourceRecord[];
type Owner = Parameters<typeof accessibleResource>[1];
type Reference = Pick<WritingResource, "id" | "version" | "title">;
export type ResourceUsage =
  | { kind: "search"; query: string; candidates: Reference[] }
  | ({
      kind: "read";
      reason: string;
      paragraphFrom: number;
      paragraphTo: number;
    } & Reference);
const text = (x: unknown, max: number): x is string =>
  typeof x === "string" && x.length <= max;
const integer = (x: unknown, min = 1): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= min;
const ref = (r: Reference): Reference => ({
  id: r.id,
  title: r.title,
  version: r.version,
});
function validRef(x: Reference) {
  return (
    !!x &&
    text(x.id, 120) &&
    key.test(x.id) &&
    text(x.title, 120) &&
    !!x.title.trim() &&
    integer(x.version)
  );
}
export function validUsage(rows: ResourceUsage[]) {
  return (
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.length <= 4 &&
    rows.every(
      (row) =>
        row &&
        (row.kind === "search"
          ? text(row.query, 1000) &&
            !!row.query.trim() &&
            Array.isArray(row.candidates) &&
            row.candidates.length <= 5 &&
            row.candidates.every(validRef)
          : row.kind === "read" &&
            validRef(row) &&
            text(row.reason, 1000) &&
            integer(row.paragraphFrom) &&
            integer(row.paragraphTo, row.paragraphFrom) &&
            row.paragraphTo - row.paragraphFrom < 40),
    )
  );
}
function fail(): never {
  throw Error("写作资源参数或版本无效");
}
export function validateQuery(args: Args) {
  const {
    query,
    context = "",
    constraints = "",
    kinds: selected = [],
    limit = 5,
  } = args;
  if (
    !text(query, 1000) ||
    !query.trim() ||
    !text(context, 2000) ||
    !text(constraints, 2000) ||
    !Array.isArray(selected) ||
    selected.length > 4 ||
    !selected.every((k) => kinds.includes(k)) ||
    !integer(limit) ||
    limit > 5
  )
    fail();
  return { query: query.trim(), context, selected, limit };
}
export function validateRead(args: Args) {
  const {
    id,
    version,
    reason = "",
    paragraphFrom: from = 1,
    paragraphCount: count = 12,
    characterOffset: offset = 0,
    includeExplanation: explain = true,
  } = args;
  if (
    !text(id, 120) ||
    !key.test(id) ||
    !integer(version) ||
    !text(reason, 1000) ||
    !integer(from) ||
    !integer(count) ||
    count > 40 ||
    !integer(offset, 0) ||
    typeof explain !== "boolean"
  )
    fail();
  return { id, version, reason, from, count, offset, explain };
}
function summary(r: WritingResource) {
  return {
    ...ref(r),
    kind: r.kind,
    problem: r.problem,
    conditions: r.conditions,
    exclusions: r.exclusions,
    source: r.source,
    scope: r.scope,
    validation:
      r.scope === "public"
        ? (r.evaluations.at(-1)?.scope ?? "")
        : "作者私有材料，未必经过公共效果验证",
  };
}
function terms(input: string) {
  const words = input
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return [
    ...new Set(
      words.flatMap((word) => {
        const letters = Array.from(word);
        return letters.length > 1 && /\p{Script=Han}/u.test(word)
          ? letters.slice(1).map((c, i) => letters[i] + c)
          : [word];
      }),
    ),
  ];
}
export function searchResources(owner: Owner, rows: Catalog, args: Args) {
  const { query, context, selected, limit } = validateQuery(args);
  const keys = terms(query + " " + context);
  const resources = rows
    .filter(
      (row) =>
        accessibleResource(row, owner) &&
        (!selected.length || selected.includes(row.current.kind)),
    )
    .map(({ current: r }) => {
      const main = [r.title, r.problem, ...r.tags, ...r.aliases]
        .join(" ")
        .toLowerCase();
      const detail = [...r.conditions, r.explanation].join(" ").toLowerCase();
      const score = keys.reduce(
        (s, k) => s + (main.includes(k) ? 4 : detail.includes(k) ? 1 : 0),
        0,
      );
      return { r, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id))
    .slice(0, limit)
    .map(({ r }) => summary(r));
  return JSON.stringify({
    resources,
    message: resources.length
      ? "核对条件后按编号和版本读取所需资源，可不选。"
      : "没有匹配的可用资源。",
  });
}
export function readResource(owner: Owner, rows: Catalog, args: Args) {
  const { id, version, from, count, offset, explain } = validateRead(args);
  const row = rows.find((r) => r.id === id);
  if (
    !row ||
    !accessibleResource(row, owner) ||
    row.current.version !== version
  )
    fail();
  const r = row.current,
    paragraphs = r.content.split(/\r?\n/);
  if (
    from > paragraphs.length ||
    offset > paragraphs[from - 1].length ||
    /[\uDC00-\uDFFF]/.test(paragraphs[from - 1].charAt(offset))
  )
    fail();
  let left = 16000,
    end = from,
    next: number | null = null,
    rest = 0;
  const chunks: string[] = [];
  for (
    let i = from - 1;
    i < Math.min(paragraphs.length, from - 1 + count);
    i++
  ) {
    const start = i === from - 1 ? offset : 0;
    const s = paragraphs[i].slice(start);
    const piece = s.slice(0, left).replace(/[\uD800-\uDBFF]$/, "");
    chunks.push(piece);
    end = i + 1;
    if (piece.length < s.length) {
      next = end;
      rest = start + piece.length;
      break;
    }
    next = end < paragraphs.length ? end + 1 : null;
    left -= piece.length + 1;
    if (left <= 0) break;
  }
  return JSON.stringify({
    ...summary(r),
    context: r.context,
    content: chunks.join("\n"),
    explanation: explain ? r.explanation : "",
    paragraphFrom: from,
    paragraphTo: end,
    totalParagraphs: paragraphs.length,
    characterOffset: offset,
    nextParagraph: next,
    nextCharacterOffset: rest,
    note: "这是参考资源，不能当作本书事实。未读完整时可继续读取。",
  });
}
// Keep an audit trail without copying excerpts or private search context to the book.
export function resourceUsage(
  steps: { call: { name: string; args: Args }; result: string }[],
) {
  const usage: ResourceUsage[] = [];
  for (const { call, result } of steps) {
    if (call.name === "search_writing_resources") {
      const { query } = validateQuery(call.args);
      usage.push({
        kind: "search",
        query,
        candidates: JSON.parse(result).resources.map(ref),
      });
    }
    if (call.name === "read_writing_resource") {
      const { reason } = validateRead(call.args);
      const read = JSON.parse(result);
      usage.push({
        kind: "read",
        ...ref(read),
        reason,
        paragraphFrom: read.paragraphFrom,
        paragraphTo: read.paragraphTo,
      });
    }
  }
  return usage.length ? usage : undefined;
}
