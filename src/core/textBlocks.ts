import { sameJson } from "./sameJson.ts";
// Plain text counts a single newline between paragraphs. Rich selections also
// count both ends of each container. Never guess offsets for unsupported nodes.
export interface DocumentNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocumentNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}
type Block = DocumentNode;
export function blockText(block: Block) {
  let text = "";
  for (const child of block.content ?? []) {
    if (child.type === "hardBreak") text += "\n";
    else if (
      child.type === "text" &&
      typeof child.text === "string" &&
      !child.text.includes("\n")
    )
      text += child.text;
    else return null;
  }
  return text;
}

// NSH coalesces adjacent text with identical marks. Normalize new rows
// without mutating any text node still referenced by a history snapshot.
export function mergeRuns(nodes: DocumentNode[]) {
  const result: DocumentNode[] = [];
  for (const node of nodes) {
    const last = result.at(-1);
    if (
      last?.type === "text" &&
      node.type === "text" &&
      sameJson({ ...last, text: "" }, { ...node, text: "" })
    )
      result[result.length - 1] = { ...last, text: last.text! + node.text! };
    else result.push(node);
  }
  return result;
}

export function sliceRuns(block: Block, from: number, to: number) {
  const out: Block[] = [];
  let pos = 0;
  for (const node of block.content ?? []) {
    if (pos >= to) break;
    if (node.type === "hardBreak") {
      if (pos >= from) out.push(node);
      pos++;
    } else {
      const text = node.text!.slice(Math.max(0, from - pos), to - pos);
      if (text) out.push({ ...node, text });
      pos += node.text!.length;
    }
  }
  return out;
}

// Enter and the first key of the next line arrive as separate Input events.
// Keep text emphasis within the same container, without extending a link.
export function continuedStyle(previous: Block | undefined) {
  if (previous?.type !== "paragraph") return;
  const marks = previous.content
    ?.at(-1)
    ?.marks?.filter((mark) =>
      ["bold", "italic", "underline", "strike"].includes(mark.type),
    );
  if (marks?.length) return { type: "text", marks };
}
export function textBlocks(doc: Block, body: string) {
  let position = 0,
    offset = 0;
  const blocks: {
    node: Block;
    text: string;
    position: number;
    offset: number;
    scope: Block;
  }[] = [];
  function visit(node: Block, scope: Block): boolean {
    if (node.type === "paragraph" || node.type === "heading") {
      const text = blockText(node);
      if (text === null) return false;
      blocks.push({ node, text, position: position + 1, offset, scope });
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
    const parent = node.type === "listItem" ? scope : node;
    if (
      !node.content?.length ||
      !node.content.every((child) => visit(child, parent))
    )
      return false;
    position++;
    return true;
  }
  if (
    !doc.content?.every((child) => visit(child, doc)) ||
    blocks.map((b) => b.text).join("\n") !== body
  )
    return [];
  return blocks;
}

export function richSpan(
  doc: Block,
  body: string,
  start: number,
  end: number,
  includeCaret = false,
) {
  let from = -1,
    to = -1;
  for (const { offset, position, text } of textBlocks(doc, body)) {
    if (start >= offset && start <= offset + text.length)
      from = position + start - offset;
    if (end >= offset && end <= offset + text.length)
      to = position + end - offset;
  }
  return from >= 0 && (to > from || (includeCaret && to === from))
    ? { from, to }
    : null;
}

export function plainSpan(
  doc: Block,
  body: string,
  selection: { type: string; anchor?: number; head?: number },
  includeCaret = false,
) {
  return plainSelection(textBlocks(doc, body), body, selection, includeCaret);
}

export function plainSelection(
  blocks: ReturnType<typeof textBlocks>,
  body: string,
  selection: { type: string; anchor?: number; head?: number },
  includeCaret = false,
) {
  const { type, anchor, head } = selection;
  if (type === "all" && body) return { start: 0, end: body.length };
  if (
    type !== "text" ||
    anchor == null ||
    head == null ||
    (!includeCaret && anchor === head)
  )
    return null;
  const from = Math.min(anchor, head),
    to = Math.max(anchor, head);
  let start = -1,
    end = -1;
  for (const { position, offset, text } of blocks) {
    if (from >= position && from <= position + text.length)
      start = offset + from - position;
    if (to >= position && to <= position + text.length)
      end = offset + to - position;
  }
  return start >= 0 && (end > start || (includeCaret && end === start))
    ? { start, end }
    : null;
}

type Format = { doc: Block; body: string };
// Patch only the affected text blocks with the same mark/heading rules as a
// flat document. Reattach them to their original wrappers without mutating
// nodes shared with chapter history. A newline in a list starts a new item.
export function patchNested(
  { doc, body }: Format,
  start: number,
  end: number,
  insert: string,
  patch: (
    format: Format,
    start: number,
    end: number,
    insert: string,
  ) => Block | null,
): Block | null {
  const blocks = textBlocks(doc, body);
  const touched = blocks.filter(
    ({ offset, text }) => start <= offset + text.length && end >= offset,
  );
  if (!touched.length) return null;
  if (!touched[0].text && start === end && insert) {
    const prior = blocks[blocks.indexOf(touched[0]) - 1];
    if (prior?.scope === touched[0].scope) touched.unshift(prior);
  }
  const base = touched[0].offset;
  const content = patch(
    {
      doc: { type: "doc", content: touched.map((b) => b.node) },
      body: touched.map((b) => b.text).join("\n"),
    },
    start - base,
    end - base,
    insert,
  )?.content;
  if (!content?.length) return null;
  const changes = new Map<Block, Block[]>();
  for (const { node } of touched) changes.set(node, []);
  const last = touched.length - 1;
  // Removing complete lines must not pull the following, untouched paragraph
  // into the deleted quote or list item.
  if (last && start === base && end === touched[last].offset && !insert)
    changes.set(touched[last].node, [touched[last].node]);
  else
    content.forEach((block, i) => {
      const index = i && i === content.length - 1 ? last : Math.min(i, last);
      changes.get(touched[index].node)!.push(block);
    });
  let valid = true;
  function update(node: Block): Block[] {
    const replacement = changes.get(node);
    if (replacement) return replacement;
    if (!node.content || node.type === "paragraph" || node.type === "heading")
      return [node];
    const siblings: Block[] = [];
    let children: Block[] = [];
    for (const child of node.content) {
      const next = update(child);
      if (node.type !== "listItem" || next.length <= 1) children.push(...next);
      else {
        for (let i = 0; i < next.length; i++) {
          if (i) {
            siblings.push({ ...node, content: children });
            children = [];
          }
          children.push(next[i]);
        }
      }
    }
    if (!children.length) return [];
    if (node.type === "listItem" && children[0].type !== "paragraph")
      valid = false;
    if (
      !siblings.length &&
      children.length === node.content.length &&
      children.every((child, i) => child === node.content![i])
    )
      return [node];
    return [...siblings, { ...node, content: children }];
  }
  const result = update(doc)[0];
  return valid && result ? result : null;
}
