import type { Authorization } from "../core/providers.ts";
import { cliTarget, type CliRun } from "../core/cliModels.ts";

// A CLI owns its login and returns one final reply. Only the app can dispatch
// book tools. Their existing argument, review and turn limits still apply.
export async function cliReply(
  code: string,
  body: string,
  run: CliRun,
  authorize: Authorization,
  signal?: AbortSignal,
) {
  const request = JSON.parse(body);
  if (
    request.model !== cliTarget(code)?.model ||
    !Array.isArray(request.messages)
  )
    throw Error("CLI 模型或消息不匹配");
  const tools =
    Array.isArray(request.tools) &&
    request.tools.length &&
    request.tool_choice !== "none";
  const prompt = [
    "你是砚舟的写作助手。请按以下消息的角色和顺序回答，不访问文件、网络或终端。",
    tools
      ? '如需调用下列书库工具，每次只返回一个 JSON 对象 {"inkboat_tool":"工具名","arguments":{}}，否则直接输出回复。'
      : "直接输出所需内容。",
    JSON.stringify({
      messages: request.messages,
      tools: tools ? request.tools : undefined,
    }),
  ].join("\n");
  if (new TextEncoder().encode(prompt).length > 2000000)
    throw Error("CLI 输入过长");
  await authorize(
    code,
    JSON.stringify({ model: request.model, prompt }),
    signal,
  );
  signal?.throwIfAborted();
  const text = await run(prompt, signal);
  signal?.throwIfAborted();
  if (!text.trim()) throw Error("CLI 未返回正文");
  let message: { role: string; content: string; tool_calls?: object[] } = {
    role: "assistant",
    content: text,
  };
  if (tools && text.trim().startsWith("{")) {
    let result;
    try {
      result = JSON.parse(text);
    } catch {
      /* ordinary prose */
    }
    if (result?.inkboat_tool) {
      if (
        !request.tools.some(
          (t: { function?: { name: string } }) =>
            t.function?.name === result.inkboat_tool,
        )
      )
        throw Error("未知书库工具");
      message = {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            index: 0,
            id: "cli_" + request.messages.length,
            type: "function",
            function: {
              name: result.inkboat_tool,
              arguments: JSON.stringify(result.arguments),
            },
          },
        ],
      };
    }
  }
  const choice = {
    index: 0,
    finish_reason: message.tool_calls ? "tool_calls" : "stop",
  };
  const raw = { choices: [{ ...choice, message }] };
  const event = { choices: [{ ...choice, delta: message }] };
  return new Response(
    request.stream
      ? "data: " + JSON.stringify(event) + "\n\ndata: [DONE]\n\n"
      : JSON.stringify(raw),
  );
}
