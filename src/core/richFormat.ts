import type { DocumentNode } from "./library.ts";
import { sameJson } from "./library.ts";
import { textBlocks } from "./textBlocks.ts";

// 2.1.3 editor.ts cleans each text run separately. Joining runs first would
// move punctuation between styles and can accidentally extend a link.
function normalizeLine(text: string) {
  return text
    .replace(/[\u3000\t ]+/g, " ")
    .replace(/ ([，。！？；：、)】》"'])/g, "$1")
    .replace(/([（【《"']) /g, "$1")
    .replace(/([^\x00-\xff]) ([^\x00-\xff])/g, "$1$2");
}

function cleanBlock(node: DocumentNode): DocumentNode[] {
  if (node.type !== "paragraph" && node.type !== "heading") {
    if (
      !["doc", "blockquote", "orderedList", "bulletList", "listItem"].includes(
        node.type,
      )
    )
      return [node];
    const content = (node.content ?? []).flatMap(cleanBlock);
    if (
      node.type === "listItem" &&
      content.length &&
      content[0].type !== "paragraph"
    )
      content.unshift({ type: "paragraph" });
    if (!content.length) {
      if (node.type !== "doc") return [];
      content.push({ type: "paragraph" });
    }
    return [{ ...node, content }];
  }

  const result: DocumentNode[] = [];
  let runs: DocumentNode[] = [];
  const finish = () => {
    if (
      node.type !== "paragraph" ||
      runs.some((run) => run.type !== "text" || run.text?.trim())
    )
      result.push({ ...node, content: runs });
    runs = [];
  };
  for (const run of node.content ?? []) {
    if (run.type === "hardBreak") {
      finish();
      continue;
    }
    if (run.type !== "text" || typeof run.text !== "string") {
      runs.push(run);
      continue;
    }
    const lines = run.text.split(/\r\n?|\n/);
    for (let i = 0; i < lines.length; i++) {
      if (i) finish();
      const line =
        node.type === "paragraph" && !runs.length
          ? lines[i].replace(/^[\u00a0\u3000\t ]+/, "")
          : lines[i];
      const text = normalizeLine(line);
      if (text) runs.push({ ...run, text });
    }
  }
  finish();
  return result;
}

/** Invoked only by 一键排版. Ordinary editing and opening never normalize. */
export function cleanDocument(doc: DocumentNode) {
  return cleanBlock(doc)[0];
}

// NSH supplies schema defaults (e.g. textAlign:null) and may reorder marks.
// Reject silently dropped attributes, marks, embeds or normalized runs before
// editing an imported chapter. Its original JSON remains in the manuscript.
export function retainedFormat(
  original: DocumentNode,
  native: DocumentNode,
): boolean {
  if (original.type !== native.type || original.text !== native.text)
    return false;
  if (
    !Object.entries(original.attrs ?? {}).every(([k, v]) =>
      sameJson(native.attrs?.[k], v),
    )
  )
    return false;
  const marks = native.marks ?? [];
  if (
    (original.marks?.length ?? 0) !== marks.length ||
    !(original.marks ?? []).every((m) =>
      marks.some((n) => retainedFormat(m, n)),
    )
  )
    return false;
  const children = native.content ?? [];
  return (
    (original.content?.length ?? 0) === children.length &&
    (original.content ?? []).every((n, i) => retainedFormat(n, children[i]))
  );
}

export function needsRichView(doc: DocumentNode, body: string) {
  // A formatted chapter may contain only paragraphs after 一键排版 removed
  // manual blank lines. It still needs the original automatic paragraph gap.
  return doc.type === "doc" && textBlocks(doc, body).length > 0;
}
