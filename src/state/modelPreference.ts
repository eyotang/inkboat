import { batch } from "nsh";
import type { Disk } from "../persistence/ports";

export type ModelEdit = {
  store?: Disk["credentials"] | null;
  key: string;
  before: string | null;
  next: string | null;
  commit: () => void;
  busy: (value: boolean) => void;
  lock: () => void;
};

export type ReferenceChange = {
  edits: ModelEdit[];
  commit: () => void;
};

export const uncertain = "设备设置未确认，请重开核对";
export const rolledBack = "保存失败，已恢复原模型选择";

// Never expose a half-renamed set of choices. A write may have succeeded
// before the storage adapter reported a failure, so include it in recovery.
export async function savePreferences(
  storage: Disk["storage"],
  edits: ModelEdit[],
) {
  const attempted: ModelEdit[] = [];
  const read = async (edit: ModelEdit) =>
    (await (edit.store ?? storage).getItem(edit.key)) ?? null;
  async function write(edit: ModelEdit, value: string | null) {
    const store = edit.store ?? storage;
    if (value === null) await store.removeItem(edit.key);
    else await store.setItem(edit.key, value);
    if ((await read(edit)) !== value) throw Error();
  }
  for (const edit of edits) edit.busy(true);
  let conflict = false;
  try {
    for (const edit of edits) {
      if (edit.store === null) continue;
      // A failed read provides no evidence that our in-memory snapshot still
      // matches disk. Keep these controls locked until a fresh successful read.
      conflict = true;
      if ((await read(edit)) !== edit.before) throw Error();
      conflict = false;
      attempted.push(edit);
      await write(edit, edit.next);
    }
    batch(() => {
      for (const edit of edits) edit.commit();
    });
    return "";
  } catch {
    for (const edit of attempted.reverse()) {
      try {
        const current = await read(edit);
        if (current === edit.before) continue;
        if (current !== edit.next) throw Error();
        await write(edit, edit.before);
      } catch {
        conflict = true;
      }
    }
    if (conflict) for (const edit of edits) edit.lock();
    return conflict ? uncertain : rolledBack;
  } finally {
    for (const edit of edits) edit.busy(false);
  }
}
