import { prefix, root } from "./compatible.ts";
export async function localModels(
  compatible = false,
  request = fetch,
): Promise<string[]> {
  const response = await request(
    root + (compatible ? "/v1/models" : "/api/tags"),
    {
      method: "GET",
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    },
  );
  if (!response.ok) throw Error();
  const result = (await response.json()) as {
    models: unknown[];
    data: unknown[];
  };
  const models = compatible ? result.data : result.models;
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
    const name = (item as { name?: unknown; id?: unknown })[
      compatible ? "id" : "name"
    ];
    if (typeof name === "string" && name.trim() && !/cloud|[\r\n]/i.test(name))
      names.add((compatible ? prefix : "") + name.trim());
  }
  return [...names].sort();
}
