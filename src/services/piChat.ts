import { maxToolSteps, transcriptLimit } from "../core/agentLimits.ts";
import { type PiStep, draftMode, systemInstruction } from "../core/pi.ts";
import { bookTools, type ToolStep } from "../core/bookTools.ts";
import { root, localModel, sampling } from "./compatible.ts";
import { claudeReply } from "./claude.ts";
import { inference, type InferenceOptions } from "./transport.ts";

// The SDK consumes the OpenAI event stream. Claude's tool_use envelope is
// converted only after the ordinary Claude request review and validation.
function claudeEvents(raw: unknown) {
  const { choices, usage } = claudeReply(raw);
  const { finish_reason, message } = choices[0];
  const delta = {
    role: "assistant",
    content: message.content,
    tool_calls: message.tool_calls?.map((t) => ({
      ...t,
      index: 0,
      function: {
        ...t.function,
        arguments: JSON.stringify(t.function.arguments),
      },
    })),
  };
  return (
    "data: " +
    JSON.stringify({ choices: [{ index: 0, finish_reason, delta }], usage }) +
    "\n\ndata: [DONE]\n\n"
  );
}
async function pipeEvents(
  response: Response,
  send: (text: string) => Promise<void>,
  signal: AbortSignal,
) {
  if (!response.body) throw Error();
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    finished = false,
    done = false,
    total = 0;
  function line(s: string) {
    if (!s.startsWith("data:")) return;
    if (done) throw Error();
    const body = s.slice(5).trim();
    if (body === "[DONE]") {
      if (!finished) throw Error();
      done = true;
      return;
    }
    const msg = JSON.parse(body);
    if (
      msg?.error != null ||
      !Array.isArray(msg.choices) ||
      msg.choices.length > 1
    )
      throw Error();
    const choice = msg.choices[0];
    if (!choice) return;
    if (
      finished ||
      choice.index !== 0 ||
      choice.delta?.tool_calls?.some((c: { index: number }) => c.index !== 0)
    )
      throw Error();
    if (choice.finish_reason != null) {
      if (!["stop", "tool_calls"].includes(choice.finish_reason)) throw Error();
      finished = true;
    }
  }
  try {
    for (;;) {
      const part = await reader.read();
      signal.throwIfAborted();
      const text = decoder.decode(part.value, { stream: !part.done });
      if ((total += text.length) > 4000000) throw Error();
      buffer += text;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const item of lines) line(item);
      if (buffer.length > 300000) throw Error();
      for (let start = 0; start < text.length; ) {
        let end = Math.min(start + 64000, text.length);
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        await send(text.slice(start, end));
        start = end;
      }
      if (part.done) break;
    }
    if (buffer) line(buffer);
    if (!finished || !done) throw Error();
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
}
export async function piChat(
  code: string,
  text: string,
  steps: ToolStep[],
  signal: AbortSignal,
  config: InferenceOptions,
  pi: PiStep,
) {
  const route = inference(code, config);
  const { name, compatible } = localModel(route.model);
  const draft = draftMode(steps.at(-1));
  const input = draft ? steps.at(-1)!.result : text;
  const history = draft ? [] : steps;
  const system = systemInstruction(draft);
  const tools = !draft && history.length < maxToolSteps;
  return pi.turn.advance(
    input,
    history,
    draft,
    signal,
    pi.progress,
    async (messages, send) => {
      const transcript = [{ role: "system", content: system }, ...messages];
      if (JSON.stringify(transcript).length > transcriptLimit(draft, steps))
        throw Error();
      const body = JSON.stringify({
        model: name,
        ...sampling(compatible, route.params),
        messages: transcript,
        stream: !route.claude,
        stream_options: !route.claude ? { include_usage: true } : undefined,
        tools: tools || (route.claude && !draft) ? bookTools : undefined,
        tool_choice: route.claude && !draft && !tools ? "none" : undefined,
      });
      const response = await route.post(
        root + (compatible ? "/v1/chat/completions" : "/api/chat"),
        compatible ? body : ollamaBody(body),
        signal,
      );
      if (!response.ok) throw Error();
      if (route.claude) await send(claudeEvents(await response.json()));
      else if (!compatible)
        await pipeOllama(response, send, signal, history.length);
      else await pipeEvents(response, send, signal);
    },
  );
}

function ollamaBody(body: string) {
  const { messages, model, tools, options, think } = JSON.parse(body);
  return JSON.stringify({
    model,
    options,
    think,
    tools,
    stream: true,
    messages: messages.map(
      (
        m: {
          role: string;
          content: string;
          tool_calls?: { function: { name: string; arguments: string } }[];
        },
        i: number,
      ) => ({
        role: m.role,
        content: m.content,
        tool_calls: m.tool_calls?.map((t) => ({
          function: {
            name: t.function.name,
            arguments: JSON.parse(t.function.arguments),
          },
        })),
        tool_name:
          m.role === "tool"
            ? messages[i - 1].tool_calls[0].function.name
            : undefined,
      }),
    ),
  });
}
async function pipeOllama(
  response: Response,
  send: (text: string) => Promise<void>,
  signal: AbortSignal,
  step: number,
) {
  if (!response.body) throw Error();
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    done = false,
    call = false,
    total = 0;
  try {
    for (;;) {
      const part = await reader.read();
      signal.throwIfAborted();
      buffer += decoder.decode(part.value, { stream: !part.done });
      const lines = buffer.split("\n");
      buffer = part.done ? "" : lines.pop()!;
      if (buffer.length > 300000) throw Error();
      let events = "";
      for (const line of lines) {
        if (!line.trim()) continue;
        if (done || (total += line.length) > 4000000) throw Error();
        const row = JSON.parse(line),
          msg = row?.message;
        if (
          row?.error != null ||
          !msg ||
          typeof msg.content !== "string" ||
          typeof row.done !== "boolean" ||
          (row.done_reason != null && row.done_reason !== "stop")
        )
          throw Error();
        const list = msg.tool_calls;
        if (
          list != null &&
          (!Array.isArray(list) || list.length > 1 || (list.length && call))
        )
          throw Error();
        const fn = list?.[0]?.function;
        if (list?.length && !fn) throw Error();
        const delta = {
          role: "assistant",
          content: msg.content,
          tool_calls: fn
            ? [
                {
                  index: 0,
                  id: "step_" + (step + 1),
                  type: "function",
                  function: {
                    name: fn.name,
                    arguments: JSON.stringify(fn.arguments),
                  },
                },
              ]
            : undefined,
        };
        call ||= !!fn;
        done = row.done;
        events +=
          "data: " +
          JSON.stringify({
            choices: [
              {
                index: 0,
                delta,
                finish_reason: done ? (call ? "tool_calls" : "stop") : null,
              },
            ],
            usage: done
              ? {
                  prompt_tokens: row.prompt_eval_count ?? 0,
                  completion_tokens: row.eval_count ?? 0,
                }
              : undefined,
          }) +
          "\n\n";
        if (events.length > 40000) {
          await send(events);
          events = "";
        }
      }
      if (events) await send(events);
      if (part.done) break;
    }
    if (!done) throw Error();
    await send("data: [DONE]\n\n");
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
}
