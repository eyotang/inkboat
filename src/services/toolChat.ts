import {
  maxToolSteps,
  transcriptLimit,
  responseLimit,
} from "../core/agentLimits.ts";
import { piChat } from "./piChat.ts";
import {
  instruction,
  draftMode,
  systemInstruction,
  type PiStep,
} from "../core/pi.ts";
import { claudeReply } from "./claude.ts";
import {
  bookTools,
  toolArgumentLimit,
  parseCall,
  type ToolStep,
  type ToolReply,
} from "../core/bookTools.ts";
import { localModel, root, sampling } from "./compatible.ts";
import { inference, type InferenceOptions } from "./transport.ts";
import { IncompleteReply } from "../core/writing.ts";
type Message = {
  content?: unknown;
  tool_calls?: {
    id?: string;
    type?: string;
    function?: { name: unknown; arguments: unknown };
  }[];
};
type Reply = {
  error?: unknown;
  message?: Message;
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  choices?: { finish_reason: string; message: Message }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};
function amount(n?: number) {
  return n !== undefined && Number.isSafeInteger(n) && n >= 0 ? n : 0;
}
export async function toolChat(
  model: string,
  text: string,
  steps: ToolStep[],
  signal: AbortSignal,
  config: InferenceOptions = fetch,
  pi?: PiStep,
): Promise<ToolReply> {
  if (pi) return piChat(model, text, steps, signal, config, pi);
  const transport = inference(model, config);
  const { compatible, name } = localModel(transport.model);
  if (!text.trim() || steps.length > maxToolSteps || signal.aborted)
    throw Error();
  const last = steps.at(-1);
  const drafting = draftMode(last);
  const messages: object[] = drafting
    ? [
        {
          role: "system",
          content: systemInstruction(drafting),
        },
        { role: "user", content: last!.result },
      ]
    : [
        {
          role: "system",
          content: instruction,
        },
        { role: "user", content: text },
      ];
  if (!drafting)
    for (const { call, result } of steps) {
      const wire = call.wire ?? call;
      const fn = {
        name: wire.name,
        arguments: compatible ? JSON.stringify(wire.args) : wire.args,
      };
      messages.push({
        role: "assistant",
        content: "",
        tool_calls: [
          compatible
            ? { type: "function", id: call.id, function: fn }
            : { function: fn },
        ],
      });
      messages.push({
        role: "tool",
        content: result,
        ...(compatible ? { tool_call_id: call.id } : { tool_name: wire.name }),
      });
    }
  if (JSON.stringify(messages).length > transcriptLimit(drafting, steps))
    throw Error("材料过长");
  const response = await transport.post(
    root + (compatible ? "/v1/chat/completions" : "/api/chat"),
    JSON.stringify({
      model: name,
      ...sampling(compatible, transport.params),
      stream: false,
      messages,
      // Keep Claude's tool definitions alongside historical tool_use blocks
      // even on the last turn, where only a text response is allowed.
      tools:
        !drafting && (steps.length < maxToolSteps || transport.claude)
          ? bookTools
          : undefined,
      tool_choice:
        !drafting && transport.claude && steps.length === maxToolSteps
          ? "none"
          : undefined,
    }),
    signal,
  );
  if (!response.ok) throw Error();
  const raw = await response.json();
  const data = (transport.claude ? claudeReply(raw) : raw) as Reply;
  if (!data || data.error != null || signal.aborted)
    throw new IncompleteReply();
  const choice = data.choices?.[0],
    msg = compatible ? choice?.message : data.message;
  if (
    !msg ||
    (compatible
      ? !Array.isArray(data.choices) || data.choices.length !== 1
      : data.done !== true ||
        (data.done_reason != null && data.done_reason !== "stop"))
  )
    throw new IncompleteReply();
  const usage = {
    inputTokens: amount(
      compatible ? data.usage?.prompt_tokens : data.prompt_eval_count,
    ),
    outputTokens: amount(
      compatible ? data.usage?.completion_tokens : data.eval_count,
    ),
  };
  const calls = msg.tool_calls;
  if (calls != null && !Array.isArray(calls)) throw new IncompleteReply();
  if (calls?.length) {
    const item = calls[0];
    if (
      drafting ||
      steps.length >= maxToolSteps ||
      calls.length !== 1 ||
      !item?.function ||
      (compatible &&
        (choice?.finish_reason !== "tool_calls" || item.type !== "function"))
    )
      throw new IncompleteReply();
    const args = item.function.arguments;
    if (JSON.stringify(args)?.length > toolArgumentLimit(item.function.name))
      throw Error();
    const call = parseCall(
      compatible ? item.id : "step_" + (steps.length + 1),
      item.function.name,
      compatible && typeof args === "string" ? JSON.parse(args) : args,
    );
    if (steps.some((s) => s.call.id === call.id)) throw Error();
    return { call, ...usage };
  }
  if (
    (compatible && choice?.finish_reason !== "stop") ||
    typeof msg.content !== "string" ||
    !msg.content.trim() ||
    msg.content.length > responseLimit(drafting)
  )
    throw new IncompleteReply();
  return { answer: msg.content.trim(), ...usage };
}
