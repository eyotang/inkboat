import type { Card } from "./cards.ts";
import type { Library } from "./library.ts";
import type { Hash } from "./storyLedger.ts";
import { characters, previousContext } from "./workflowMaterials.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
export type WorkflowCheckContext = {
  state?: string;
  characters?: string;
  rules?: string;
  previousTail?: string;
};

export function workflowCheckContext(
  book: Book,
  chapter: Chapter,
  hash: Hash,
  cards: readonly Card[] = book.cards.filter(
    (c) => c.referenceId === undefined,
  ),
  draft?: string,
): WorkflowCheckContext {
  const index = book.chapters.indexOf(chapter);
  if (index < 0) throw Error("核对章节不属于当前作品");
  // Never use the current chapter's old version, later entries or unconfirmed proposals.
  const { memo, story } = previousContext(book, index, hash, 2400);
  const previousTail =
    book.chapters[index - 1]?.body
      .slice(-600)
      .replace(/^[\uDC00-\uDFFF]/, "") ?? "";
  const material =
    draft ??
    [
      chapter.title,
      chapter.prosePlan?.summary,
      chapter.prosePlan?.detail,
      ...(chapter.prosePlan?.planMeta?.characters ?? []),
      chapter.body,
      previousTail,
    ].join("\n");
  return {
    previousTail,
    state: story,
    characters: characters(book, material, cards),
    rules: [book.prosePlan?.writingRules, memo].filter(Boolean).join("\n"),
  };
}
