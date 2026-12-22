import { claudeReply } from "./claude.ts";
import { nativeReply } from "./nativeReply.ts";
import { generation, completion } from "./compatible.ts";
import { EmptyReply, tasks, type Run, type Task } from "../core/writing.ts";
import { inference, type InferenceOptions } from "./transport.ts";
export async function runLocal(
  model: string,
  idea: string,
  task: Task,
  config: InferenceOptions = fetch,
): Promise<Run> {
  if (
    !model.trim() ||
    !idea.trim() ||
    /cloud/i.test(model) ||
    !Object.hasOwn(tasks, task)
  )
    throw Error("需要本地模型与输入");
  const transport = inference(model, config);
  const { signal, params } = transport;
  const call = generation(
    transport.model,
    transport.workflowScene ? idea : tasks[task] + "\n" + idea,
    false,
    params,
    transport.system,
  );
  const response = await transport.post(call.url, call.body, signal);
  if (!response.ok) throw Error("生成失败");
  const raw = await response.json();
  const data = transport.claude ? claudeReply(raw) : raw;
  const result = call.compatible
    ? completion(data as Parameters<typeof completion>[0])
    : nativeReply(data);
  if (typeof result.response !== "string" || !result.response.trim())
    throw new EmptyReply();
  return {
    task,
    model: model.trim(),
    output: result.response.trim(),
    time: Date.now(),
    inputTokens: result.prompt_eval_count ?? 0,
    outputTokens: result.eval_count ?? 0,
    applied: false,
  };
}
