import { tasks, type Run, type Task } from "../core/writing.ts";
export async function runLocal(
  model: string,
  idea: string,
  task: Task,
  request = fetch,
): Promise<Run> {
  if (
    !model.trim() ||
    !idea.trim() ||
    /cloud/i.test(model) ||
    !Object.hasOwn(tasks, task)
  )
    throw Error("需要本地模型与输入");
  const response = await request("http://127.0.0.1:11434/api/generate", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model.trim(),
      stream: false,
      prompt: tasks[task] + "\n" + idea,
    }),
  });
  if (!response.ok) throw Error("生成失败");
  const result = (await response.json()) as {
    response: string;
    prompt_eval_count?: number;
    eval_count?: number;
  };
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
