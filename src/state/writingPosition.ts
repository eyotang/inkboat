import { signal } from "nsh";
import {
  positionStorageKey,
  positionPreferenceKey,
  positionKey,
  savePosition,
  restorePosition,
  positionTable,
  type WritingPositionTable,
} from "../core/writingPosition";
import type { Session } from "./session";
import type { Disk } from "../persistence/ports";

export function createWritingPosition(session: Session, disk: Disk) {
  const { storage } = disk;
  const enabled = signal(true),
    ready = signal(false),
    warning = signal("");
  let rows: WritingPositionTable = {};
  let queue = Promise.all([
    storage.getItem(positionPreferenceKey),
    storage.getItem(positionStorageKey),
  ])
    .then(([preference, table]) => {
      enabled.set(preference !== "false");
      rows = positionTable(table);
    })
    .catch(() => {
      warning.set("本机写作位置无法读取");
    })
    .finally(() => ready.set(true));
  function write(key: string, value: string) {
    queue = queue
      .then(() => storage.setItem(key, value))
      .then(() => {
        warning.set("");
      })
      .catch(() => {
        warning.set("本机写作位置未保存，请检查存储空间");
      });
  }
  // A staged change (and its rollback) must reflect what actually reached disk.
  function persistEnabled(next: boolean) {
    const result = queue.then(async () => {
      try {
        await storage.setItem(positionPreferenceKey, String(next));
        enabled.set(next);
        warning.set("");
        return true;
      } catch {
        warning.set("本机写作位置未保存，请检查存储空间");
        return false;
      }
    });
    queue = result.then(() => {});
    return result;
  }
  function toggle() {
    if (!ready()) return;
    enabled.set(!enabled());
    write(positionPreferenceKey, String(enabled()));
  }
  function chapter(
    owner: ReturnType<Session["b"]>,
    draft: ReturnType<Session["c"]>,
  ) {
    const key = () => positionKey(owner, draft, disk.fingerprint);
    const document = () =>
      draft.formatted?.body === draft.body ? draft.formatted.doc : draft.rich;
    return {
      read() {
        const id = key(),
          row = id && rows[id];
        return enabled() && row
          ? restorePosition(row, draft.body, document())
          : null;
      },
      remember(pos: number, scrollTop: number) {
        if (
          !ready() ||
          !session.ready() ||
          session.failed() ||
          !session.data().books.includes(owner)
        )
          return;
        const id = key();
        if (!id) return;
        rows[id] = savePosition(
          draft.body,
          pos,
          scrollTop,
          Date.now(),
          document(),
        );
        rows = positionTable(JSON.stringify(rows));
        write(positionStorageKey, JSON.stringify(rows));
      },
    };
  }
  return {
    hint: signal(false),
    enabled,
    ready,
    warning,
    toggle,
    persistEnabled,
    chapter,
    snapshot: () => ({
      enabled: enabled(),
      rows: positionTable(JSON.stringify(rows)),
      fingerprint: disk.fingerprint,
    }),
    async merge(imported: WritingPositionTable, preference?: boolean) {
      await queue;
      if (Object.keys(imported).length) {
        rows = positionTable(JSON.stringify({ ...rows, ...imported }));
        write(positionStorageKey, JSON.stringify(rows));
        await queue;
        if (warning()) return false;
      }
      return preference === undefined || preference === enabled()
        ? true
        : persistEnabled(preference);
    },
    drain: () => queue,
  };
}
