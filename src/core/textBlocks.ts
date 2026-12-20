// Plain text counts a single newline between paragraphs. Rich selections also
// count both ends of each container. Never guess offsets for unsupported nodes.
type Block = { type: string; text?: string; content?: Block[] };
export function textBlocks(doc: Block, body: string) {
  let position = 0,
    offset = 0;
  const blocks: {
    node: Block;
    text: string;
    position: number;
    offset: number;
  }[] = [];
  function visit(node: Block): boolean {
    if (node.type === "paragraph" || node.type === "heading") {
      if (
        node.content?.some(
          (t) =>
            t.type !== "text" ||
            typeof t.text !== "string" ||
            t.text.includes("\n"),
        )
      )
        return false;
      const text = node.content?.map((t) => t.text).join("") ?? "";
      blocks.push({ node, text, position: position + 1, offset });
      offset += text.length + 1;
      position += text.length + 2;
      return true;
    }
    if (
      !["blockquote", "bulletList", "orderedList", "listItem"].includes(
        node.type,
      )
    )
      return false;
    position++;
    if (!node.content?.length || !node.content.every(visit)) return false;
    position++;
    return true;
  }
  if (
    !doc.content?.every(visit) ||
    blocks.map((b) => b.text).join("\n") !== body
  )
    return [];
  return blocks;
}

export function richSpan(doc: Block, body: string, start: number, end: number) {
  let from = -1,
    to = -1;
  for (const { offset, position, text } of textBlocks(doc, body)) {
    if (start >= offset && start <= offset + text.length)
      from = position + start - offset;
    if (end >= offset && end <= offset + text.length)
      to = position + end - offset;
  }
  return from >= 0 && to > from ? { from, to } : null;
}
