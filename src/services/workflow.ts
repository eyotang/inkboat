import { nativeReply } from "./nativeReply.ts";
import { generation, completion } from "./compatible.ts";
import { tasks, type Run, type Task } from "../core/writing.ts";
export async function runLocal(
  model: string,
  idea: string,
  task: Task,
  config: typeof fetch | {temperature: number} = fetch,
): Promise<Run> {
  if (
    !model.trim() ||
    !idea.trim() ||
    /cloud/i.test(model) ||
    !Object.hasOwn(tasks, task)
  )
    throw Error("需要本地模型与输入");
  const request = typeof config === "function" ? config : fetch;
  const temperature = typeof config === "function" ? undefined : config.temperature;
  const call = generation(model, tasks[task] + "\n" + idea, false, temperature);
  const response = await request(call.url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    headers: { "Content-Type": "application/json" },
    body: call.body,
  });
  if (!response.ok) throw Error("生成失败");
  const data = await response.json();
  const result = call.compatible
    ? completion(data as Parameters<typeof completion>[0])
    : nativeReply(data);
  if (typeof result.response !== "string" || !result.response.trim())
    throw Error("模型没有返回结果");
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
