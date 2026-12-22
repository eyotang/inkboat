import { computed, signal } from "nsh";
import type { Session } from "./session";
import type { Disk } from "../persistence/ports";
type Book = ReturnType<Session["b"]>;

// The native lock is the authority. Only chapter numbers, never the text or
// model response, are read from the task files. Results come from the library.
export function createStudyWindows(
  { data, ready, failed, repo }: Session,
  disk: Disk,
  local: (owner: Book) => boolean,
  idle: () => boolean,
) {
  const locks = disk.dataDir ? disk.studyLock : undefined;
  const observed = signal(new Map<number, number[]>());
  const notice = signal("");
  const elsewhere = (owner: Book) =>
    observed().has(owner.localBookId) && !local(owner);
  const live = computed(() =>
    data().books.flatMap((owner) =>
      elsewhere(owner)
        ? observed()
            .get(owner.localBookId)!
            .flatMap((n) => owner.chapters[n - 1] ?? [])
        : [],
    ),
  );
  let last = "";
  function scan() {
    if (!locks) return;
    const raw = locks.active();
    if (last === raw) return;
    const owners: Record<string, number[]> = JSON.parse(raw);
    observed.set(
      new Map(
        Object.entries(owners).map(([id, numbers]) => [Number(id), numbers]),
      ),
    );
    last = raw;
  }
  let viewers = 0;
  let stop: (() => void) | undefined;
  function watch() {
    if (++viewers === 1) stop = subscribe();
    return () => {
      if (--viewers === 0) {
        stop?.();
        stop = undefined;
      }
    };
  }
  function subscribe() {
    if (!locks) return () => {};
    let disposed = false,
      refreshing = false;
    const valid = () => !disposed && ready() && !failed() && idle();
    async function refresh() {
      if (disposed || refreshing || !ready()) return;
      refreshing = true;
      try {
        scan();
        if (valid()) {
          await repo.refreshStudy(data, data.set, valid);
          if (!disposed) notice.set("");
        }
      } catch {
        if (!disposed)
          notice.set("其他窗口的书库变化未同步，请保留当前改稿并重新打开砚舟");
      } finally {
        refreshing = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
      last = "";
      observed.set(new Map());
      notice.set("");
    };
  }
  return {
    scan,
    watch,
    elsewhere,
    notice,
    live,
    observing: () => data().books.some(elsewhere),
    acquire(owner: Book, numbers: number[]) {
      if (!locks) return;
      const token = locks.enter(
        String(owner.localBookId),
        JSON.stringify(numbers),
      );
      if (!token) {
        scan();
        throw Error("此项目正在其他窗口拆解");
      }
      return () => {
        locks.leave(token);
        try {
          scan();
        } catch {
          last = "";
        }
      };
    },
  };
}
