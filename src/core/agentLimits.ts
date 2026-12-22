import { chapterDraftLimit } from "./revisionFormat.ts";
export const maxToolSteps = 12;

// Only chapter work gets space for a full manuscript plus JSON escaping.
// Ordinary chat, short stories and unrelated tools keep their original limit.
export function chapterMode(mode: boolean | string) {
  return mode === true || mode === "newChapter" || mode === "selection";
}
export function responseLimit(mode: boolean | string) {
  return chapterMode(mode) ? chapterDraftLimit : 100000;
}
export function transcriptLimit(
  mode: boolean | string,
  steps: { call: { name: string; args: Record<string, unknown> } }[],
) {
  return chapterMode(mode) ||
    steps.some(
      ({ call }) =>
        (call.name === "read_chapter" && call.args.purpose === "revision") ||
        (call.name === "prepare_writing" && call.args.target === "chapter"),
    )
    ? 100000 + 2 * chapterDraftLimit
    : 100000;
}
