export async function outline(model: string, idea: string, request = fetch) {
  if (!model.trim() || !idea.trim() || /cloud/i.test(model))
    throw Error("需要本地模型与构思");
  const response = await request("http://127.0.0.1:11434/api/generate", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model.trim(),
      stream: false,
      prompt:
        "根据构思拟定小说大纲。首行为书名，其后每行一个章节标题，不要编号或解释。\n" +
        idea,
    }),
  });
  if (!response.ok) throw Error("生成失败");
  const result = (await response.json()) as { response: string };
  const [name, ...titles] = result.response
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!name || !titles.length || titles.length > 200)
    throw Error("模型输出格式错误");
  return { name, titles };
}
