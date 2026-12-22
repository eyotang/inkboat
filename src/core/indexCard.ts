import type { IndexContext } from "./indexContext.ts";
import { indexRules, indexSchema } from "./indexContract.ts";
import { paragraphs, readJSON } from "./analysis.ts";
import type { PaceCard } from "./studyCheckpoint.ts";

type Schema = {
  type: string;
  $ref?: string;
  properties: Record<string, Schema>;
  required: string[];
  items: Schema;
  maxItems: number;
  enum?: string[];
  minLength: number;
  maxLength: number;
  minimum: number;
  maximum: number;
};
const schema: Schema & { $defs: Record<string, Schema> } =
  JSON.parse(indexSchema);
function validate(s: Schema, x: unknown, path: string, body: string) {
  if (s.$ref) s = schema.$defs[s.$ref.slice(8)];
  function invalid(): never {
    throw Error("章节索引字段无效 · " + path);
  }
  switch (s.type) {
    case "array":
      if (!Array.isArray(x) || x.length > s.maxItems) invalid();
      x.forEach((v, i) => validate(s.items, v, path + "[" + i + "]", body));
      break;
    case "object": {
      if (!x || typeof x !== "object" || Array.isArray(x)) invalid();
      for (const k of s.required ?? [])
        if (!Object.hasOwn(x, k)) throw Error("章节索引缺少 " + path + "." + k);
      for (const [k, v] of Object.entries(x)) {
        if (!Object.hasOwn(s.properties, k)) invalid();
        validate(s.properties[k], v, path + "." + k, body);
      }
      break;
    }
    case "string": {
      if (typeof x !== "string" || (s.enum && !s.enum.includes(x))) invalid();
      const n = Array.from(x).length;
      if (n < s.minLength || n > s.maxLength) invalid();
      if (path.endsWith(".quote") && !body.includes(x))
        throw Error("章节索引引文不在原文中 · " + path);
      break;
    }
    case "boolean":
      if (typeof x !== "boolean") invalid();
      break;
    case "integer":
    case "number":
      if (
        typeof x !== "number" ||
        !Number.isFinite(x) ||
        (s.type === "integer" && !Number.isSafeInteger(x)) ||
        x < s.minimum ||
        x > s.maximum
      )
        invalid();
      break;
    default:
      invalid();
  }
}
type Source = { title: string; body: string; agentPace?: PaceCard };
export function indexText(body: string) {
  const lines = paragraphs(body).join("\n");
  if (lines.length <= 40000) return { text: lines, truncated: false };
  const chars = Array.from(lines);
  return {
    text: chars.slice(0, 40000).join(""),
    truncated: chars.length > 40000,
  };
}
export function indexMessages(
  source: Source,
  number: number,
  context: IndexContext,
) {
  const system =
    indexRules +
    "\n只输出一个符合以下 JSON Schema 的对象。不要添加包装字段。\n" +
    indexSchema;
  const user = JSON.stringify({
    narrativeOrder: number,
    title: source.title,
    ...indexText(source.body),
    ...context,
    entities: [],
    knownFacts: [],
  });
  return { system, user };
}
export function indexAnswer(
  output: string,
  number: number,
  body: string,
  context?: IndexContext,
) {
  const raw = readJSON(output);
  validate(schema, raw, "ChapterCard", body);
  const doc = raw as {
    narrativeOrder: number;
    stateChanges: unknown[];
    knowledge: unknown[];
    threads: { action: string; threadId?: string }[];
  };
  if (doc.narrativeOrder !== number) throw Error("章节索引的目录序号不符");
  if (doc.stateChanges.length || doc.knowledge.length)
    throw Error("拆书索引不能包含人物状态或知情记录");
  if (context)
    for (const touch of doc.threads) {
      if (
        touch.action !== "plant" &&
        !context.openThreads.some((t) => t.threadId === touch.threadId)
      )
        throw Error("章节索引引用了未知线索");
    }
  return JSON.stringify(raw);
}
type Row = Record<string, any>;
const list = (v: unknown): Row[] => (Array.isArray(v) ? v : []);
export function paceFromCard(
  data: Row,
  key: string,
  document?: string,
): PaceCard {
  const payoffs = list(data.payoffs),
    hook = list(data.hooks).find((h) => h?.position === "end");
  return {
    key,
    document,
    oneLine: typeof data.oneLine === "string" ? data.oneLine : "",
    payoffCount: payoffs.length,
    payoffPeak: payoffs.reduce(
      (n, p) =>
        Number.isSafeInteger(p?.strength) ? Math.max(n, p.strength) : n,
      0,
    ),
    payoffTypes: payoffs.flatMap((p) =>
      typeof p?.type === "string" ? [p.type] : [],
    ),
    info: list(data.facts).length,
    endHook:
      typeof hook?.type === "string"
        ? {
            type: hook.type,
            strength: Number.isSafeInteger(hook.strength)
              ? hook.strength
              : undefined,
          }
        : undefined,
  };
}
