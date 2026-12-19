export function validFolder(s: unknown): s is string {
  return typeof s === "string" && /^[a-z0-9_\-\u3400-\u9fff]{1,32}$/.test(s);
}
export function directory(base: string | null, name: string) {
  if (!base || (name !== "" && !validFolder(name))) throw Error("归档目录无效");
  return name ? base + "/inkboat-archives-" + name : base;
}
