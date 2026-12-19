export const tasks = {
  章纲: "根据构思拟定小说大纲。首行为书名，其后每行一个章节标题，不要编号或解释。",
  正文: "依照用户输入的章纲创作本章，只输出小说正文。",
  设定: "按人物、动机、背景、冲突整理故事设定。",
  润色: "保留含义和叙述视角，润色所提供片段，只返回正文。",
  扩写: "保持叙述视角扩写所给片段，直接输出正文。",
  纠错: "仅修正错字和标点，返回修正后的片段。",
  取名: "根据以下要求拟定备选名称并解释含义。",
  简介: "根据所给内容写一段不泄露结局的小说简介。",
  拆解: "分析所给片段的节奏、冲突、人物目标与悬念。",
  自定义: "依照用户输入的写作指令完成任务。",
};
export type Task = keyof typeof tasks;
export type Run = {
  task: Task;
  model: string;
  output: string;
  time: number;
  inputTokens: number;
  outputTokens: number;
  applied: boolean;
};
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
export function parseOutline(text: string) {
  const [name, ...titles] = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!name || !titles.length || titles.length > 200)
    throw Error("模型输出格式错误");
  return { name, titles };
}
