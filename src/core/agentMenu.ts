// PiComposer's token rules use UTF-16 caret offsets, just like NSH Input.
// Preserve the existing "paste the entire slash command, then choose" flow.
export function menuTrigger(text: string, caret = text.length) {
  const prefix = text.slice(0, caret);
  const typed = prefix.match(/(^|\s)([/$@])([^\s/$@]*)$/);
  const pasted = !typed && text.match(/^()([/$@])([^\s/$@]*)\s/);
  const match = typed || pasted;
  if (!match) return null;
  const token = match[2] + match[3];
  const end = typed ? prefix.length : token.length;
  const start = end - token.length;
  const tail = text.slice(end).replace(/^\s/, "");
  return {
    kind: match[2] === "@" ? "reference" : "skill",
    start,
    end,
    query: match[3],
    clean: text.slice(0, start) + tail,
  };
}
