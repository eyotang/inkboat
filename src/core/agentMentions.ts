// PiComposer locates the first standalone occurrence of each registered title.
// Offsets are UTF-16 indices shared by NSH's text input.
export type AgentReference = {
  kind: "breakdown" | "chapter";
  id: number;
  title: string;
};
export function validReference(r: AgentReference) {
  return (
    !!r &&
    Object.keys(r).every((k) => k === "kind" || k === "id" || k === "title") &&
    (r.kind === "chapter" || r.kind === "breakdown") &&
    Number.isSafeInteger(r.id) &&
    r.id > 0 &&
    typeof r.title === "string" &&
    !!r.title.trim()
  );
}
export function mentionTokens<T extends AgentReference>(
  text: string,
  refs: readonly T[],
) {
  const taken = new Set<number>();
  const tokens: { start: number; end: number; reference: T }[] = [];
  for (const reference of refs) {
    if (!reference.title) continue;
    const token = "@" + reference.title;
    for (
      let start = text.indexOf(token);
      start >= 0;
      start = text.indexOf(token, start + 1)
    ) {
      const end = start + token.length;
      if (
        (start && !/\s/.test(text[start - 1])) ||
        (end < text.length && !/\s/.test(text[end])) ||
        taken.has(start)
      )
        continue;
      tokens.push({ start, end, reference });
      taken.add(start);
      break;
    }
  }
  return tokens;
}
export function mentionLabel(ref: AgentReference) {
  return (
    (ref.kind === "breakdown" ? "参考书" : "章节") +
    " · " +
    ref.title +
    " #" +
    ref.id
  );
}
export function submittedReferences(
  text: string,
): AgentReference[] | undefined {
  const refs = JSON.parse(text).本轮参考?.引用;
  if (Array.isArray(refs) && refs.length && refs.every(validReference))
    return refs;
}
