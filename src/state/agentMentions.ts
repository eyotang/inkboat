import { signal } from "nsh";
import { mentionTokens, type AgentReference } from "../core/agentMentions";
import type { Session } from "./session";
type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
type Pick = AgentReference &
  ({ kind: "chapter"; source: Chapter } | { kind: "breakdown"; source: Book });
export function createMentions(session: Session, invalidate: () => void) {
  const picks = signal<Pick[]>([]);
  const project = (source: Book): Pick => ({
    source,
    kind: "breakdown",
    id: source.localBookId,
    title: source.name,
  });
  const chapter = (source: Chapter, index: number): Pick => ({
    source,
    kind: "chapter",
    id: index + 1,
    title: source.title,
  });
  function current(r: Pick) {
    if (r.kind === "chapter")
      return (
        session.b().chapters[r.id - 1] === r.source &&
        r.source.title === r.title
      );
    return (
      r.source.studySource &&
      session.data().books.includes(r.source) &&
      r.source.localBookId === r.id &&
      r.source.name === r.title
    );
  }
  const tokens = (text: string) => mentionTokens(text, picks().filter(current));
  function sync(text: string) {
    const next = tokens(text).map((t) => t.reference);
    if (next.length !== picks().length) picks.set(next);
  }
  function add(row: Pick) {
    if (
      !current(row) ||
      !row.title.trim() ||
      picks().some((p) => row.source === p.source)
    )
      return;
    picks.set([...picks(), row]);
    invalidate();
  }
  function candidates(query: string) {
    const list: Pick[] = [];
    const taken = new Set(picks().map((p) => p.source));
    for (const b of session.data().books) {
      if (
        b.studySource &&
        b.name.trim() &&
        !taken.has(b) &&
        b.name.toLowerCase().includes(query)
      )
        list.push(project(b));
      if (list.length >= 6) break;
    }
    for (const [i, c] of session.b().chapters.entries()) {
      if (
        !taken.has(c) &&
        c.title.trim() &&
        (c.title + " " + c.volume).toLowerCase().includes(query)
      )
        list.push(chapter(c, i));
      if (list.length >= 12) break;
    }
    return list;
  }
  function remove(text: string, row: Pick) {
    const token = tokens(text).find((t) => t.reference === row);
    picks.set(picks().filter((p) => p !== row));
    invalidate();
    if (!token) return text;
    return (
      text.slice(0, token.start) + text.slice(token.end).replace(/^ /, "")
    );
  }
  const references = (text: string) =>
    tokens(text).map(({ reference: { kind, id, title } }) => ({
      kind,
      id,
      title,
    }));
  return {
    picks,
    add,
    sync,
    remove,
    references,
    project,
    chapter,
    candidates,
    tokens,
    restore: (rows: Pick[]) => picks.set(rows.filter(current)),
  };
}
