import type { ToolStep, ToolCall } from "./toolCatalog.ts";
import { volumeOrder, type Library } from "./library.ts";
import { blank } from "./queue.ts";
type Book = Library["books"][number];

// The author approved one chapter. A platform prompt cannot authorize tool
// calls to start other jobs, install a script, or change an existing draft.
export function chapterToolAllowed(
  owner: Book,
  steps: ToolStep[],
  call: ToolCall,
) {
  const { name, args } = call;
  if (steps.at(-1)?.call.name === "write_prose") return false;
  if (name === "ask_author" || name === "control_session") return true;
  if (name === "list_chapters" || name === "read_references") return true;
  if (name === "read_book")
    return ["chapters", "references", "info"].includes(
      String(args.view ?? "info"),
    );
  if (name === "read_chapter" && args.purpose !== "revision") return true;
  if (!["read_chapter", "prepare_writing", "write_prose"].includes(name))
    return false;
  if (args.draftId || args.standalone || args.selection) return false;
  if (
    !steps.some(
      (s) =>
        s.call.name === "list_chapters" ||
        (s.call.name === "read_book" && s.call.args.view === "chapters"),
    )
  )
    return false;
  if (args.chapterId !== undefined) {
    const chapter = owner.chapters[Number(args.chapterId) - 1];
    return !!chapter && !chapter.body && blank(chapter) && !chapter.step;
  }
  return (
    name !== "read_chapter" &&
    (args.volumeId === undefined ||
      args.volumeId === String(volumeOrder(owner).length))
  );
}
