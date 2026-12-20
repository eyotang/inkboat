import { chapter } from "./library.ts";
import { textLibrary } from "./desk.ts";
import type { Run } from "./writing.ts";
export function breakdown(name: string, text: string) {
  const owner = textLibrary(name, text).books[0],
    body = owner.chapters[0].body;
  const titles = Array.from(
    body.matchAll(
      /^[ \t　]*第[零〇一二三四五六七八九十百千万两0-9０-９]+[章节回][^\r\n]{0,100}$/gmu,
    ),
  );
  if (titles.length) {
    const parts = titles.map((t, i) => ({
      ...chapter(i + 1),
      title: t[0].trim(),
      body: body.slice(t.index, titles[i + 1]?.index),
    }));
    if (titles[0].index)
      parts.unshift({
        ...chapter(1),
        title: "引言",
        body: body.slice(0, titles[0].index),
      });
    owner.chapters = parts;
  }
  return owner;
}
export function dialogue(runs: Run[], thread: string, question: string) {
  const history = runs
    .filter((r) => r.turn?.thread === thread && !r.turn.removed && !r.revision)
    .slice(0, 6)
    .reverse()
    .map((r) => ({ 提问: r.turn!.question, 回答: r.output }));
  return JSON.stringify({ 最近对话: history, 本轮: question });
}
