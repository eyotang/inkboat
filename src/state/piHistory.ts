import { signal } from "nsh";
import { branch, linkTurn, piFile, piResume } from "../core/piHistory";
import { piHistoryStore, PiFileConflict } from "../persistence/piHistory";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
type Book = ReturnType<Session["b"]>;
export function createPiHistory(
  session: Session,
  disk: Desktop,
  thread: () => string,
  busy: () => boolean,
  cancel: () => void,
) {
  const store = piHistoryStore(disk);
  const cursor = signal<Run | null>(null),
    expanded = signal(false);
  const notices = signal(new Map<string, string>());
  const errors = signal(new Set<string>());
  const pending = signal(new Set<string>());
  const rows = (book: Book = session.b(), id = thread()) =>
    book.runs.filter((r) => r.turn?.thread === id && !r.turn.removed);
  const sessionId = () => rows()[0]?.pi?.session;
  const selected = () =>
    cursor() && rows().some((r) => r.pi?.id === cursor()!.pi?.id)
      ? cursor()!.pi?.id
      : undefined;
  const path = () => branch(rows(), selected());
  function reset() {
    cursor.set(null);
    expanded.set(false);
  }
  function choose(row: Run) {
    if (busy() || !row.pi || !rows().includes(row)) return;
    cancel();
    cursor.set(rows()[0] === row ? null : row);
    expanded.set(false);
  }
  function update(id: string, message = "", conflict = false) {
    const list = new Map(notices()),
      flags = new Set(errors());
    if (message) list.set(id, message);
    else list.delete(id);
    if (conflict) flags.add(id);
    else flags.delete(id);
    notices.set(list);
    errors.set(flags);
  }
  const notice = () => notices().get(sessionId() || "") || "";
  const conflict = () => errors().has(sessionId() || "");
  function sync(owner: Book, id: string, reveal = false) {
    const list = rows(owner, id);
    const key = list[0]?.pi?.session;
    if (!key) return;
    const revision = session.repo.current();
    const snapshot = piFile(list, owner.localBookId);
    const wait = new Set(pending());
    wait.add(key);
    pending.set(wait);
    update(key);
    void session.repo
      .drain()
      .then(async (saved) => {
        if (
          saved.revision < revision ||
          saved.primary !== "saved" ||
          !session.data().books.includes(owner)
        )
          throw Error();
        await store.sync(snapshot, reveal);
        if (rows(owner, id)[0] === list[0])
          update(key, reveal ? "Pi 会话已校验" : "");
      })
      .catch((e) => {
        update(
          key,
          e instanceof PiFileConflict
            ? e.message
            : "Pi 会话文件未同步，请检查书库保存状态后重试",
          e instanceof PiFileConflict,
        );
      })
      .finally(() => {
        const wait = new Set(pending());
        wait.delete(key);
        pending.set(wait);
      });
  }
  function record(
    owner: Book,
    run: Run,
    id: string,
    pi: boolean,
    tools: string[],
    parent?: string,
  ) {
    const list = rows(owner, id);
    if (!pi && !list.some((r) => r.pi)) return;
    if (list[0] !== run) throw Error();
    linkTurn(list, parent, tools, () => crypto.randomUUID());
    if (owner === session.b() && id === thread()) reset();
  }
  function resume() {
    const list = rows();
    if (!list[0]?.pi) return;
    return piResume(
      piFile(list, session.b().localBookId).raw,
      list,
      selected(),
    );
  }
  // Check the durable copy before the first model request, never between
  // tool steps. Recomputing the window also detects a changed selection.
  async function load(active: () => boolean) {
    const owner = session.b(),
      id = thread(),
      revision = session.repo.current();
    const list = rows(owner, id),
      leaf = selected();
    if (!list[0]?.pi) return;
    const key = list[0].pi.session;
    const snapshot = piFile(list, owner.localBookId);
    const current = () =>
      active() &&
      session.ready() &&
      !session.failed() &&
      session.b() === owner &&
      thread() === id &&
      selected() === leaf &&
      session.repo.current() === revision;
    try {
      const state = await session.repo.drain();
      if (state.primary !== "saved" || !current()) throw Error();
      const raw = await store.sync(snapshot);
      if (!current()) throw Error();
      update(key);
      return piResume(raw, list, leaf);
    } catch (e) {
      if (!current()) throw e;
      update(
        key,
        e instanceof PiFileConflict
          ? e.message
          : "Pi 会话读取未完成，请检查本机保存状态",
        e instanceof PiFileConflict,
      );
      throw e;
    }
  }
  function restore() {
    const list = rows();
    const key = sessionId();
    if (
      !key ||
      !conflict() ||
      !session.ready() ||
      session.failed() ||
      busy() ||
      pending().has(key)
    )
      return;
    cancel();
    const fresh = crypto.randomUUID();
    session.edit(() => {
      for (const row of list) row.pi!.session = fresh;
    });
    sync(session.b(), thread());
  }
  const leaves = () => {
    const all = rows(),
      parents = new Set(all.map((r) => r.pi?.parent));
    return all.filter((r) => r.pi && !parents.has(r.pi.id));
  };
  return {
    rows,
    path,
    leaves,
    selected,
    choose,
    reset,
    expanded,
    record,
    remove: store.remove,
    resume,
    sync,
    load,
    restore,
    notice,
    conflict,
    file: !!disk.dataDir,
    syncing: () => pending().has(sessionId() || ""),
    check: () => {
      if (!busy() && !session.failed()) sync(session.b(), thread(), true);
    },
  };
}
export type PiHistory = ReturnType<typeof createPiHistory>;
