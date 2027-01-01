import { computed, effect, signal, untracked } from "nsh";
import type { Disk } from "../persistence/ports";
import { positionKey, findPositionIndex } from "../core/writingPosition";
import type { Session } from "./session";

import type { ListeningVisit as Visit } from "../core/listeningPosition";
type Book = ReturnType<Session["b"]>;
const key = "listening.lastBook.v1";
const matches = (book: Book, row: Visit) =>
  book.localBookId === row.book && (book.profile?.created ?? 0) === row.created;

export function validVisits(input: Visit & { prior?: Visit[] }) {
  const head = input,
    prior = Array.isArray(head?.prior) ? head.prior : [];
  const list: Visit[] = [];
  for (const r of [head, ...prior]) {
    if (
      !r ||
      !Number.isSafeInteger(r.book) ||
      r.book < 1 ||
      !Number.isSafeInteger(r.index) ||
      r.index < 0 ||
      !Number.isFinite(r.created) ||
      typeof r.chapter !== "string" ||
      r.chapter.length > 160
    )
      continue;
    if (
      r.time != null &&
      (!Number.isFinite(r.time) || r.time < Date.now() - 180 * 86400000)
    )
      continue;
    list.push({
      book: r.book,
      created: r.created,
      index: r.index,
      chapter: r.chapter,
      body: r.body === true,
      time: r.time,
    });
    if (list.length >= 100) break;
  }
  return list;
}

// The writing index belongs to the editor. Each book keeps a separate
// listening destination. Offset zero can mean the heading or the first line.
export function createListeningHistory(
  session: Session,
  disk: Disk,
  reader: () => boolean,
  warn: (text: string) => void,
) {
  const rows = signal<Visit[]>([]),
    loaded = signal(false);
  let pending = Promise.resolve();
  const ready = disk.storage
    .getItem(key)
    .then((raw) => {
      if (!raw) return;
      rows.set(validVisits(JSON.parse(raw)));
    })
    .catch(() => {
      /* Corrupt shortcuts have no effect on the manuscript. */
    })
    .finally(() => loaded.set(true));
  const recent = computed(() => {
    const row = rows()[0];
    if (!row || !session.ready() || session.untouched()) return;
    return session.data().books.find((b) => matches(b, row));
  });
  const visit = computed(() => rows().find((r) => matches(session.b(), r)));
  const index = computed(() => {
    if (!reader()) return session.b().index;
    const row = visit(),
      b = session.b();
    if (!row?.chapter) return 0;
    const at = findPositionIndex(b, row.chapter, row.index, disk.fingerprint);
    return at >= 0 ? at : b.index;
  });
  function mark(at: number, body: boolean) {
    if (!reader() || !session.ready() || !loaded() || session.untouched())
      return;
    const b = session.b(),
      item = b.chapters[at];
    const row: Visit = {
      book: b.localBookId,
      created: b.profile?.created ?? 0,
      index: at,
      chapter: item ? (positionKey(b, item, disk.fingerprint) ?? "") : "",
      body,
      time: Date.now(),
    };
    const prior = rows()
      .filter((r) => !matches(b, r))
      .slice(0, 99);
    save([row, ...prior]);
  }
  function save(list: Visit[]) {
    const [row, ...prior] = list;
    rows.set(list);
    const raw = row ? JSON.stringify({ ...row, prior }) : "";
    const result = pending.then(() =>
      raw ? disk.storage.setItem(key, raw) : disk.storage.removeItem(key),
    );
    pending = result.catch(() =>
      warn("未能保存最近听过的作品，本次仍可继续听"),
    );
    return result;
  }
  const entered = computed(() =>
    reader() && session.ready() && loaded() ? session.b() : null,
  );
  effect(() => {
    const book = entered();
    if (!book) return;
    untracked(() => {
      const at = index(),
        current = book.chapters[at],
        next = book.chapters[at + 1];
      if (
        visit() &&
        next &&
        current?.body.length &&
        current.listen === current.body.length
      ) {
        if (next.listen)
          session.edit(() => {
            next.listen = 0;
          });
        mark(at + 1, false);
      } else mark(at, !!visit()?.body);
    });
  });
  function open(book: Book) {
    const at = session.data().books.indexOf(book);
    if (!session.ready() || at < 0 || session.untouched()) return false;
    if (session.data().index !== at && !session.canChangeBook()) return false;
    if (session.data().index !== at)
      session.edit(() => {
        session.data().index = at;
      });
    return true;
  }
  return {
    ready,
    snapshot: () => rows().slice(),
    restore(incoming: Visit[], replace: boolean) {
      if (!replace && !incoming.length) return pending;
      const retained = rows().filter((row) =>
        session.data().books.some((book) => matches(book, row)),
      );
      const combined =
        replace || !retained.length
          ? incoming
          : [
              retained[0],
              ...[...retained.slice(1), ...incoming].sort(
                (a, b) => (b.time ?? 0) - (a.time ?? 0),
              ),
            ];
      return save(combined.slice(0, 100));
    },
    recent,
    open,
    index,
    body: () => !!visit()?.body,
    mark,
    drain: () => pending,
  };
}
