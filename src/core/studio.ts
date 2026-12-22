import { chapter } from "./library.ts";
import { textLibrary } from "./desk.ts";
import type { Run } from "./writing.ts";
import { referenceChapters } from "./referenceChapters.ts";
export function breakdown(name: string, text: string, format = "plain") {
  const owner = textLibrary(name, text).books[0];
  const parts = referenceChapters(owner.chapters[0].body, format);
  if (parts.length)
    owner.chapters = parts.map((part, i) => ({ ...chapter(i + 1), ...part }));
  return owner;
}
export function dialogue(runs: Run[], thread: string, question: string) {
  const history = runs
    .filter(
      (r) =>
        r.turn?.thread === thread &&
        !r.turn.removed &&
        !r.revision &&
        !r.turn.newChapter &&
        !r.turn.material &&
        !r.turn.creation &&
        !r.turn.skill,
    )
    .slice(0, 6)
    .reverse()
    .map((r) => ({
      提问: r.turn!.question,
      引用: r.turn!.references,
      作者决定: r.turn!.decisions,
      回答: r.turn!.paused ? undefined : r.output,
    }));
  return JSON.stringify({ 最近对话: history, 本轮: question });
}
