export async function localModels(request = fetch): Promise<string[]> {
  const response = await request("http://127.0.0.1:11434/api/tags", {
    method: "GET",
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) throw Error();
  const { models } = (await response.json()) as { models: unknown[] };
  if (!Array.isArray(models)) throw Error();
  const names = new Set<string>();
  for (const item of models) {
    if (
      !item ||
      typeof item !== "object" ||
      "remote_host" in item ||
      "remote_model" in item
    )
      continue;
    const name = (item as { name?: unknown }).name;
    if (typeof name === "string" && name.trim() && !/cloud|[\r\n]/i.test(name))
      names.add(name.trim());
  }
  return [...names].sort();
}
