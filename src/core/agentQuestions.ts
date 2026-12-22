// Wire contract of agent-pi/extensions/yichuang.ts ask_author. The model
// can request choices, never issue a platform confirmation or grant itself
// permission to adopt text, run a script, or change the current work.
const option = {
  type: "object",
  properties: {
    title: { type: "string", minLength: 1, maxLength: 120 },
    description: { type: "string", minLength: 1, maxLength: 500 },
  },
  required: ["title"],
  additionalProperties: false,
};
export const authorFields = {
  question: { type: "string", minLength: 1, maxLength: 1000 },
  afterAnswer: { type: "string", enum: ["continue", "pause"] },
  multiple: { type: "boolean" },
  options: { type: "array", items: option, maxItems: 8 },
};
type Choice = { title: string; description?: string };
export type AuthorPrompt = {
  question: string;
  afterAnswer: "continue" | "pause";
  multiple: boolean;
  options: Choice[];
};
function text(value: unknown, max: number) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw Error("问题或建议格式有误");
  return value.trim();
}
export function authorPrompt(args: Record<string, unknown>): AuthorPrompt {
  const { afterAnswer, options = [], multiple = false } = args;
  if (
    Object.keys(args).some((k) => !Object.hasOwn(authorFields, k)) ||
    (afterAnswer !== "continue" && afterAnswer !== "pause") ||
    !Array.isArray(options) ||
    options.length > 8 ||
    typeof multiple !== "boolean"
  )
    throw Error("提问参数有误");
  const choices = options.map((o) => {
    if (
      !o ||
      typeof o !== "object" ||
      Array.isArray(o) ||
      Object.keys(o).some((k) => !Object.hasOwn(option.properties, k))
    )
      throw Error("建议格式有误");
    return {
      title: text(o.title, 120),
      description:
        o.description === undefined ? undefined : text(o.description, 500),
    };
  });
  return {
    question: text(args.question, 1000),
    afterAnswer,
    multiple,
    options: choices,
  };
}

export function answerAuthor(
  prompt: AuthorPrompt,
  indices: number[],
  body: string,
  action: "pause" | "continue",
) {
  const text = body.trim();
  if (
    text.length > 4000 ||
    (!indices.length && !text) ||
    (!prompt.multiple && indices.length > 1) ||
    new Set(indices).size !== indices.length ||
    indices.some((i) => !Number.isInteger(i) || !prompt.options[i])
  )
    throw Error("请选择建议或填写回答");
  const selected = indices.map((i) => prompt.options[i].title);
  const result = JSON.stringify({
    selectedIds: indices.map((i) => "o" + (i + 1)),
    selected,
    text,
    nextAction: action,
  });
  const record = [
    prompt.question,
    selected.length ? "作者选择 · " + selected.join("、") : "",
    text ? (selected.length ? "补充 · " : "回答 · ") + text : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { result, record };
}
