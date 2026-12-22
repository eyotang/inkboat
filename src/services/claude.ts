import { IncompleteReply } from "../core/writing.ts";
import { claudePreset } from "../core/providers.ts";

// The existing generation and agent services share a chat payload. Convert
// that payload before consent, including tool history, never after review.
type Message = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }[];
  tool_call_id?: string;
};
type Schema = { name: string; description: string; parameters: object };
type Request = {
  model: string;
  messages: Message[];
  stream?: boolean;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  tools?: { type: "function"; function: Schema }[];
  tool_choice?: "none";
};

function invalid(): never {
  throw Error("Claude 请求格式不正确");
}
export function claudeBody(json: string, model: string) {
  const data: Request = JSON.parse(json);
  if (
    !data ||
    data.model !== model ||
    !Array.isArray(data.messages) ||
    !data.messages.length
  )
    invalid();
  const maxTokens = data.max_tokens ?? claudePreset.maxOutputTokens;
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) invalid();
  if (
    data.temperature !== undefined &&
    (typeof data.temperature !== "number" ||
      data.temperature < 0 ||
      data.temperature > 1 ||
      data.top_p !== undefined)
  )
    throw Error("Claude 的温度须为 0 至 1，且不能同时指定 Top P");
  if (
    data.top_p !== undefined &&
    (typeof data.top_p !== "number" || data.top_p <= 0 || data.top_p > 1)
  )
    invalid();
  let system: string | undefined;
  const messages: object[] = [];
  const calls = new Set<string>();
  let previous: Message["role"] | undefined;
  let pending: string | undefined;
  for (const msg of data.messages) {
    if (
      typeof msg?.content !== "string" ||
      (msg.role !== "assistant" && msg.tool_calls !== undefined) ||
      (msg.role !== "tool" && msg.tool_call_id !== undefined)
    )
      invalid();
    if (msg.role === "system" && !messages.length && system === undefined) {
      system = msg.content;
    } else if (
      !calls.size &&
      msg.content.trim() &&
      (msg.role === "user" ||
        (msg.role === "assistant" &&
          previous === "user" &&
          msg.tool_calls === undefined))
    ) {
      // Pi restores reviewed pairs before this request. A paused turn ends
      // on the author's decision, so two successive user messages are valid.
      messages.push({ role: msg.role, content: msg.content });
    } else if (
      msg.role === "assistant" &&
      (previous === "user" || previous === "tool") &&
      !pending &&
      msg.content === "" &&
      Array.isArray(msg.tool_calls) &&
      msg.tool_calls.length === 1
    ) {
      const tool = msg.tool_calls[0];
      if (
        tool?.type !== "function" ||
        typeof tool.id !== "string" ||
        !tool.id.trim() ||
        calls.has(tool.id) ||
        typeof tool.function?.name !== "string" ||
        !tool.function.name.trim() ||
        typeof tool.function.arguments !== "string"
      )
        invalid();
      const input: unknown = JSON.parse(tool.function.arguments);
      if (!input || typeof input !== "object" || Array.isArray(input))
        invalid();
      pending = tool.id;
      calls.add(tool.id);
      messages.push({
        role: "assistant",
        content: [
          { type: "tool_use", id: pending, name: tool.function.name, input },
        ],
      });
    } else if (msg.role === "tool" && pending && msg.tool_call_id === pending) {
      messages.push({
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: pending, content: msg.content },
        ],
      });
      pending = undefined;
    } else invalid();
    previous = msg.role;
  }
  if (previous !== "user" && previous !== "tool") invalid();
  const tools = data.tools?.map((tool) => {
    const { name, description, parameters } = tool.function;
    return { name, description, input_schema: parameters };
  });
  return JSON.stringify({
    model,
    system,
    messages,
    max_tokens: maxTokens,
    stream: data.stream === true,
    temperature: data.temperature,
    top_p: data.top_p,
    tools,
    tool_choice:
      data.tool_choice === "none"
        ? { type: "none" }
        : tools?.length
          ? { type: "auto", disable_parallel_tool_use: true }
          : undefined,
  });
}

type Usage = {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
};
type Block = {
  type: string;
  text?: string;
  input?: unknown;
  name?: string;
  id?: string;
};
type Reply = {
  type: string;
  role?: string;
  content: Block[];
  stop_reason: string | null;
  usage?: Usage;
  error?: unknown;
};
function incomplete(): never {
  throw new IncompleteReply();
}
function count(n?: number) {
  return n !== undefined && Number.isSafeInteger(n) && n >= 0 ? n : 0;
}
function inputTokens(usage?: Usage) {
  return count(
    count(usage?.input_tokens) +
      count(usage?.cache_read_input_tokens) +
      count(usage?.cache_creation_input_tokens),
  );
}

// Normalize only completed text and single native tool calls. Existing
// per-tool argument and chapter-version checks still run in toolChat.
export function claudeReply(value: unknown) {
  const data = value as Reply;
  if (
    data?.type !== "message" ||
    data.error != null ||
    data.role !== "assistant" ||
    !Array.isArray(data.content)
  )
    incomplete();
  let content = "";
  let tool: Block | undefined;
  for (const block of data.content) {
    if (block?.type === "text" && typeof block.text === "string")
      content += block.text;
    else if (
      block?.type === "tool_use" &&
      !tool &&
      typeof block.id === "string" &&
      typeof block.name === "string" &&
      block.input &&
      typeof block.input === "object" &&
      !Array.isArray(block.input)
    )
      tool = block;
    else if (block?.type !== "thinking" && block?.type !== "redacted_thinking")
      incomplete();
  }
  if (
    tool
      ? data.stop_reason !== "tool_use"
      : data.stop_reason !== "end_turn" || !content.trim()
  )
    incomplete();
  return {
    choices: [
      {
        finish_reason: tool ? "tool_calls" : "stop",
        message: {
          content,
          tool_calls: tool
            ? [
                {
                  id: tool.id,
                  type: "function",
                  function: { name: tool.name, arguments: tool.input },
                },
              ]
            : undefined,
        },
      },
    ],
    usage: {
      prompt_tokens: inputTokens(data.usage),
      completion_tokens: count(data.usage?.output_tokens),
    },
  };
}

type StreamEvent = {
  type: string;
  message?: Reply;
  index?: number;
  content_block?: Block;
  delta?: { type?: string; text?: string; stop_reason?: string };
  usage?: Usage;
  error?: unknown;
};

// Anthropic sends one named SSE per JSON line. message_stop is distinct
// from the stop reason; require both, even if text has already arrived.
export function claudeEventReader() {
  let event = "";
  let state: "start" | "content" | "ending" | "done" = "start";
  let block: string | undefined;
  let index = 0,
    input = 0,
    output = 0;
  return (line: string) => {
    if (line.startsWith(":")) return;
    if (state === "done") incomplete();
    if (line.startsWith("event:")) {
      if (event) incomplete();
      event = line.slice(6).trim();
      return;
    }
    if (!line.startsWith("data:")) incomplete();
    const data: StreamEvent = JSON.parse(line.slice(5));
    if (!data || data.error != null || (event && event !== data.type))
      incomplete();
    event = "";
    if (data.type === "ping") return;
    if (state === "start") {
      const msg = data.message;
      if (
        data.type !== "message_start" ||
        msg?.type !== "message" ||
        msg.error != null ||
        msg.role !== "assistant" ||
        msg.stop_reason != null ||
        !Array.isArray(msg.content) ||
        msg.content.length
      )
        incomplete();
      input = inputTokens(msg.usage);
      output = count(msg.usage?.output_tokens);
      state = "content";
      return;
    }
    if (state === "ending") {
      if (data.type !== "message_stop") incomplete();
      state = "done";
      return {
        response: "",
        done: true,
        prompt_eval_count: input,
        eval_count: output,
      };
    }
    if (data.type === "message_delta") {
      if (block || data.delta?.stop_reason !== "end_turn") incomplete();
      if (data.usage?.output_tokens !== undefined)
        output = count(data.usage.output_tokens);
      state = "ending";
      return;
    }
    if (data.index !== index) incomplete();
    if (data.type === "content_block_start") {
      if (block || !data.content_block) incomplete();
      block = data.content_block.type;
      if (block === "thinking" || block === "redacted_thinking") return;
      if (block !== "text" || typeof data.content_block.text !== "string")
        incomplete();
      if (data.content_block.text)
        return { response: data.content_block.text, done: false };
      return;
    }
    if (!block) incomplete();
    if (data.type === "content_block_stop") {
      block = undefined;
      index++;
      return;
    }
    if (data.type !== "content_block_delta" || !data.delta) incomplete();
    if (
      block === "thinking" &&
      (data.delta.type === "thinking_delta" ||
        data.delta.type === "signature_delta")
    )
      return;
    if (
      block !== "text" ||
      data.delta.type !== "text_delta" ||
      typeof data.delta.text !== "string"
    )
      incomplete();
    return { response: data.delta.text, done: false };
  };
}
