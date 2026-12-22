import {
  linkKey,
  publication,
  publishAnswers,
  sameCatalog,
} from "../core/attachmentPublication";
import type { AttachmentRecord } from "../core/attachments";
import { studyHash } from "../exchange/breakdown";
import type { Session } from "./session";

type Book = ReturnType<Session["b"]>;
export type PublicationTarget = {
  owner: Book;
  thread: string;
  scope: string;
  row: AttachmentRecord;
  source: Book;
};
export function linkedProject(session: Session, target: PublicationTarget) {
  const key = linkKey(target.scope, target.row, studyHash);
  return session
    .data()
    .books.find(
      (b) =>
        b.studyProject?.attachmentLinks?.includes(key) &&
        sameCatalog(b, target.source),
    );
}
export async function publishAttachment(
  session: Session,
  target: PublicationTarget,
  current: () => boolean,
) {
  const { owner, thread, scope, row, source } = target;
  const { data, edit, repo } = session;
  const key = linkKey(scope, row, studyHash);
  const work = publication(source, row, key, studyHash);
  let stamp = repo.current();
  const valid = () =>
    current() &&
    session.ready() &&
    !session.failed() &&
    repo.current() === stamp;
  const check = () => {
    if (!valid()) throw Error("目录或会话已变化，请重新核对");
  };
  let next = work.next(),
    at = Date.now();
  while (!next.done) {
    if (Date.now() - at > 16) {
      await new Promise<void>((resolve) => setTimeout(resolve, 1));
      check();
      at = Date.now();
    }
    next = work.next();
  }
  const candidate = next.value;
  const tasks =
    owner.researchTasks?.filter(
      (t) =>
        t.thread === thread &&
        t.kind === "breakdown" &&
        "attachmentId" in t.target &&
        t.target.attachmentId === row.id &&
        t.target.revision === row.revision,
    ) ?? [];
  const copy = (b: Book) => {
    for (const task of tasks) publishAnswers(b, task, studyHash);
  };
  copy(candidate);
  const find = (books: Book[]) =>
    books.find((b) => b.studyProject && sameCatalog(b, source));
  let dest = find(data().books);
  check();
  if (repo.guarded) {
    const saved = await repo.importStudy(
      data,
      candidate,
      find,
      (lib) => data.set(lib),
      valid,
    );
    stamp++;
    check();
    dest = saved.book;
  } else if (!dest) {
    edit(() => {
      data().books.push(candidate);
    });
    stamp++;
    dest = candidate;
  }
  if (
    dest !== candidate &&
    !dest.studyProject?.attachmentLinks?.includes(key)
  ) {
    const existing = dest;
    check();
    edit(() => {
      (existing.studyProject!.attachmentLinks ??= []).push(key);
      copy(existing);
    });
    stamp++;
  }
  const saved = await repo.drain();
  if (saved.primary === "failed" || saved.copy === "failed")
    throw Error("工作台保存未完成，请检查本机书库与备份");
  check();
  return stamp;
}
