import { claudeEventReader } from "./claude.ts";
import { nativeReply } from "./nativeReply.ts";
import { generation, eventReader } from "./compatible.ts";
import type { Run } from "../core/writing.ts";
import { inference, type InferenceOptions } from "./transport.ts";

export async function streamLocal(
  model: string,
  input: string,
  chunk: (value: string) => void,
  signal: AbortSignal,
  config: InferenceOptions = fetch,
): Promise<Run> {
  const transport = inference(model, config);
  if (!model.trim() || /cloud/i.test(model) || !input.trim())
    throw Error("请填写本地模型与续写输入");
  const call = generation(
    transport.model,
    transport.workflowScene
      ? input
      : "延续片段的文风，只输出新增正文。\n" + input,
    true,
    transport.params,
    transport.system,
  );
  const response = await transport.post(call.url, call.body, signal);
  if (response.status === 429) throw Error("模型请求过于频繁");
  if (!response.ok || !response.body) throw Error("本机流式接口不可用");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let rest = "",
    output = "",
    finished = false,
    inputTokens = 0,
    outputTokens = 0;
  const event = transport.claude ? claudeEventReader() : eventReader();
  function row(line: string) {
    if (!line.trim()) return;
    const msg = call.compatible
      ? event(line)
      : nativeReply(JSON.parse(line), true);
    if (msg === undefined) return;
    if (finished || typeof msg.response !== "string")
      throw Error("续写数据异常");
    output += msg.response;
    if (output.length > 1000000) throw Error("续写过长");
    if (msg.response) chunk(output);
    if (msg.done === true) {
      finished = true;
      inputTokens = Number.isSafeInteger(msg.prompt_eval_count)
        ? (msg.prompt_eval_count ?? 0)
        : 0;
      outputTokens = Number.isSafeInteger(msg.eval_count)
        ? (msg.eval_count ?? 0)
        : 0;
    }
  }
  try {
    for (;;) {
      const { value, done } = await reader.read();
      rest += decoder.decode(value, { stream: !done });
      const parts = rest.split("\n");
      rest = parts.pop()!;
      for (const line of parts) row(line);
      if (rest.length > 4000000) throw Error("响应过长");
      if (done) break;
    }
    row(rest);
    if (!finished || !output.trim() || signal.aborted) throw Error("续写中断");
    return {
      task: transport.workflowScene ? "正文" : "续写",
      output,
      model: model.trim(),
      time: Date.now(),
      inputTokens,
      outputTokens,
      applied: false,
    };
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
