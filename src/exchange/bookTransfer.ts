import { portableIds } from "./portableIds.ts";
export { decodeBookBytes } from "./bookEncoding.ts";
import type { TransferBook } from "../core/bookTransfer.ts";
import { readTransfer, singleBook } from "./legacy.ts";

type Row = Record<string, any>;

function validateRows(rows: Row[], owner: string) {
  const ids = new Set<string>();
  for (const row of rows) {
    if (
      !row ||
      typeof row.title !== "string" ||
      row.deletedAt != null ||
      (row.bookId != null && String(row.bookId) !== owner) ||
      !(
        (typeof row.id === "string" && row.id.trim()) ||
        Number.isSafeInteger(row.id)
      ) ||
      ids.has(String(row.id))
    )
      throw Error();
    ids.add(String(row.id));
  }
  return ids;
}

export function parseBookJson(text: string) {
  const data = JSON.parse(text);
  if (
    data?.version !== 1 ||
    !data.book ||
    typeof data.book.title !== "string" ||
    !Array.isArray(data.chapters) ||
    !Array.isArray(data.volumes)
  )
    throw Error();
  const owner = String(data.book.id);
  const volumes = validateRows(data.volumes, owner);
  validateRows(data.chapters, owner);
  for (const row of data.chapters)
    if (
      !volumes.has(String(row.volumeId)) ||
      typeof row.textContent !== "string"
    )
      throw Error();
  const book = readTransfer(text).books[0];
  if (
    book.cards.some(
      (c) => c.referenceId !== undefined || c.reviewedGroup !== undefined,
    )
  )
    throw Error();
  const referenceSummary = summarizeBookReference(data.reference);
  const warning = referenceSummary
    ? "备份含参考数据（" + referenceSummary + "），将一并导入写作台参考面板"
    : "";
  return { book, warning, referenceSummary };
}

export function summarizeBookReference(ref?: Row | null) {
  if (!ref) return "";
  const items: [string, unknown][] = [
    [
      "大纲",
      Array.isArray(ref.outlineNodes)
        ? ref.outlineNodes.filter((node: Row) => node.nodeType === 1)
        : [],
    ],
    ["角色", ref.characters],
    ["常用词", ref.commonWords],
    ["角色关系", ref.characterRelations],
    ["设定", ref.worldSettings],
    ["时间线事件", ref.timelineEvents],
    ["故事线", ref.storylines],
    ["故事节点", ref.storylineNodes],
  ];
  return items
    .flatMap(([name, rows]) =>
      Array.isArray(rows) && rows.length ? [name + " " + rows.length] : [],
    )
    .join(" / ");
}

export function exportBookJson(book: TransferBook) {
  const data = singleBook(book, true);
  portableIds(data);
  data.book.chapterCount = data.chapters.length;
  if (!book.profile) {
    data.book.intro = "";
    data.inkboat.notes = book.notes;
  }
  return JSON.stringify(data, null, 2);
}
