export function validFolder(s: unknown): s is string {
  return typeof s === "string" && /^[a-z0-9_\-\u3400-\u9fff]{1,32}$/.test(s);
}
export function externalFolder(value: unknown): boolean {
  return typeof value === "string" && /^@[a-f0-9]{32}$/.test(value);
}
export function directory(base: string | null, name: string) {
  if (base && externalFolder(name)) return name;
  if (!base || (name !== "" && !validFolder(name))) throw Error("归档目录无效");
  return name ? base + "/inkboat-archives-" + name : base;
}
