import type { Library } from "./library.ts";
import { checkLedger, ledgerIndex, type Hash } from "./storyLedger.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];

// A task stores references, never a second copy of a proposal. Removing or
// replacing it in the ledger therefore takes effect on the next request.
function* candidates(book: Book, hash: Hash, through: number) {
  const task = book.workflow;
  if (
    !task ||
    task.single ||
    (task.status !== "running" && task.status !== "queued") ||
    !task.id.trim() ||
    !Number.isSafeInteger(book.localBookId) ||
    book.localBookId < 1
  )
    return;
  const chapters = book.chapters.slice(0, through);
  const notes = new Map<string | undefined, string[]>();
  for (const m of book.memories ?? []) {
    if (m.scope !== "book") continue;
    const group = notes.get(m.afterChapterKey) ?? [];
    group.push(m.content);
    notes.set(m.afterChapterKey, group);
  }
  let author = hash(JSON.stringify([book.storyOpening, notes.get(undefined)]));
  for (const { no, current, proposed } of ledgerIndex({ chapters }, hash)) {
    const chapter = chapters[no - 1];
    const { workflowId, storyCorrection, memoryKey } = chapter;
    // The ledger stamp covers the full preceding text, but not an author's
    // subsequent corrections or replacement of an accepted ledger page.
    const anchored = memoryKey ? notes.get(memoryKey) : undefined;
    if (current || storyCorrection?.text.trim() || anchored) {
      author = hash(
        JSON.stringify([author, no, current, storyCorrection, anchored]),
      );
      continue;
    }
    if (
      !proposed?.model?.trim() ||
      !workflowId ||
      chapter.workflowIncomplete ||
      chapter.step
    )
      continue;
    try {
      checkLedger(proposed.text, chapter.body, true);
    } catch {
      // A stale or invalid quote must not block the writer or become context.
      continue;
    }
    const link = hash(
      JSON.stringify([
        "workflow-story-v1",
        book.localBookId,
        task.id,
        workflowId,
        author,
        proposed,
      ]),
    );
    yield { index: no - 1, proposed, link };
  }
}

// Call only immediately after the writer has indexed its own completed chapter.
export function workflowStoryLink(book: Book, chapter: Chapter, hash: Hash) {
  const index = book.chapters.indexOf(chapter);
  const task = book.workflow;
  if (
    index < 0 ||
    !task ||
    task.currentChapterId !== chapter.workflowId ||
    task.model !== chapter.proposedPage?.model
  )
    return;
  for (const row of candidates(book, hash, index + 1))
    if (row.index === index) return row.link;
}

// Read-only prompt view. Preserve the target chapter's object identity and
// never promote a page on the author's actual book, even temporarily.
export function isolatedWorkflowSnapshot(
  book: Book,
  hash: Hash,
  before?: Chapter,
): Book {
  const through = before ? book.chapters.indexOf(before) : book.chapters.length;
  if (through < 0) throw Error("生成章节不属于当前作品");
  const links = new Set(book.workflow?.storyLinks);
  if (!links.size || !through) return book;
  let chapters: Chapter[] | undefined;
  for (const { index, proposed, link } of candidates(book, hash, through)) {
    if (!links.has(link)) continue;
    chapters ??= book.chapters.slice();
    chapters[index] = {
      ...chapters[index],
      storyPage: { ...proposed, text: { ...proposed.text } },
      proposedPage: undefined,
    };
  }
  return chapters ? { ...book, chapters } : book;
}
