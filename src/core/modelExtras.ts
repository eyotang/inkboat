// Keep extras deliberately narrower than a request body. Each nested key and
// value has a bounded schema. No arbitrary strings, URLs, headers or prompts.
type Json = Record<string, unknown>;
const object = (x: unknown): x is Json =>
  x !== null && typeof x === "object" && !Array.isArray(x);
const number = (n: unknown, min: number, max: number, integer = false) =>
  typeof n === "number" &&
  Number.isFinite(n) &&
  (!integer || Number.isSafeInteger(n)) &&
  n >= min &&
  n <= max;
const effort = (x: unknown) =>
  typeof x === "string" &&
  ["none", "minimal", "low", "medium", "high", "xhigh"].includes(x);
const flag = (value: unknown, key: string) =>
  object(value) &&
  Object.keys(value).length === 1 &&
  typeof value[key] === "boolean";
function valid(key: string, v: unknown, compatible: boolean, claude: boolean) {
  if (key === "top_k") return number(v, 1, 10000, true);
  if (claude) return false;
  switch (key) {
    case "seed":
      return number(v, 0, 2147483647, true);
    case "min_p":
    case "typical_p":
      return number(v, 0, 1);
    case "frequency_penalty":
    case "presence_penalty":
      return number(v, -2, 2);
  }
  if (!compatible) {
    if (key === "repeat_penalty") return number(v, 0, 10);
    if (key === "repeat_last_n") return number(v, -1, 1000000, true);
    return false;
  }
  switch (key) {
    case "enable_thinking":
      return typeof v === "boolean";
    case "reasoning_effort":
      return effort(v);
    case "chat_template_kwargs":
      return flag(v, "enable_thinking");
    case "thinking":
      return (
        object(v) &&
        Object.keys(v).length === 1 &&
        (v.type === "enabled" || v.type === "disabled")
      );
    case "reasoning":
      return (
        flag(v, "enabled") ||
        (object(v) && Object.keys(v).length === 1 && effort(v.effort))
      );
    case "repetition_penalty":
      return number(v, 0, 10);
    case "thinking_budget":
      return number(v, 1, 1000000, true);
    default:
      return false;
  }
}
export function extraParameters(
  raw: string | undefined,
  compatible: boolean,
  claude = false,
): Json {
  if (raw === undefined || raw === "") return {};
  if (typeof raw !== "string" || raw.length > 4096)
    throw Error("额外请求参数须为 4096 字符以内的 JSON 对象");
  if (!raw.trim()) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {}
  if (!object(data)) throw Error("额外请求参数须为 JSON 对象");
  // An overwritten JSON member is invisible after parsing. Refuse duplicate
  // fields so a hidden earlier value cannot survive in saved editor text.
  const fields = (s: string) =>
    (s.match(/"(?:[^"\\]|\\.)*"\s*:/g) || []).length;
  if (fields(raw) !== fields(JSON.stringify(data)))
    throw Error("额外请求参数含重复字段");
  for (const [k, v] of Object.entries(data)) {
    if (!valid(k, v, compatible, claude))
      throw Error("额外请求参数含禁用字段、超限值或当前接口不支持的选项");
  }
  return data;
}
