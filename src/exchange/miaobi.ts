import { sameJson, type Library } from "../core/library.ts";
import {
  validateMiaobi,
  validateMiaobiRecords,
  type MiaobiMessage,
  type MiaobiSession,
} from "../core/miaobi.ts";

type Book = Library["books"][number];
type Row = Record<string, any>;
type Table = {
  db: string;
  store: string;
  keyPath?: string | null;
  records: Row[];
};
const database = "ew-local-ai-chat";

// Only the fields displayed by the editor belong in the local book. Preserve
// unknown service metadata on the original record, even when editing a title.
function metadata(s: MiaobiSession, bookId: string, id = s.id) {
  return {
    id,
    bookId,
    title: s.title,
    createTime: s.createTime,
    updateTime: s.updateTime,
  };
}
function message({
  id,
  role,
  content,
  createTime,
  steps,
  sources,
}: MiaobiMessage): MiaobiMessage {
  return {
    id,
    role,
    content,
    createTime,
    ...(steps && {
      steps: steps.map(({ id, label, status, detail }) => ({
        id,
        label,
        status,
        ...(detail !== undefined && { detail }),
      })),
    }),
    ...(sources && {
      sources: sources.map(({ kind, id, label }) => ({ kind, id, label })),
    }),
  };
}

// Both session and message deletion in the reference implementation use global IDs. A copied
// local book can contain the exact same IDs as its source. Remap on export only.
function allocator() {
  const used = new Set<number>();
  let next = -1;
  return {
    reserve: (id: number) => used.add(id),
    allocate(id: number) {
      if (used.has(id)) {
        while (used.has(next)) next--;
        id = next--;
      }
      used.add(id);
      return id;
    },
  };
}

export function chatArchive(
  table: Table = { db: database, store: "kv", keyPath: null, records: [] },
) {
  const supported =
    table.db === database && table.store === "kv" && table.keyPath == null;
  const rows = new Map(table.records.map((row) => [row.key, row]));
  const owners = new Map<string, number>();
  const sessions = allocator(),
    messages = allocator();
  for (const [key, row] of rows) {
    if (typeof key !== "string") continue;
    if (key.startsWith("messages:")) {
      sessions.reserve(Number(key.slice(9)));
      if (Array.isArray(row.value))
        for (const m of row.value)
          if (Number.isSafeInteger(m?.id)) messages.reserve(m.id);
    }
    if (!key.startsWith("sessions:") || !Array.isArray(row.value)) continue;
    for (const entry of row.value) {
      if (!["number", "string"].includes(typeof entry?.id)) continue;
      const id = String(entry.id);
      owners.set(id, (owners.get(id) ?? 0) + 1);
      sessions.reserve(Number(id));
    }
  }

  // Never resolve a messages key on behalf of two different books. Old rows
  // that cannot be scoped and validated remain opaque in the original ZIP.
  function read(bookId: string) {
    const list = rows.get("sessions:" + bookId)?.value;
    const valid = new Map<number, MiaobiSession>();
    if (supported && Array.isArray(list))
      for (const entry of list) {
        if (
          entry?.bookId !== bookId ||
          !Number.isSafeInteger(entry.id) ||
          owners.get(String(entry.id)) !== 1 ||
          Object.hasOwn(entry, "messages")
        )
          continue;
        const row = rows.get("messages:" + entry.id);
        const session = { ...entry, messages: row ? row.value : [] };
        try {
          validateMiaobiRecords([session], bookId);
        } catch {
          continue;
        }
        valid.set(entry.id, session);
      }
    return valid;
  }

  function restore(book: Book, bookId: string) {
    const imported = read(bookId);
    if (!imported.size) return;
    book.miaobi = Array.from(imported.values(), (s) => ({
      ...metadata(s, String(book.localBookId)),
      messages: s.messages.map(message),
    }));
    if (book.archive) book.archive.miaobiProjected = true;
  }

  // Called only on the temporary parsed input of combineArchives. The source
  // session IDs and the book IDs are remapped separately by that importer.
  function isolateMessages(destination: Table) {
    if (!supported) return;
    const taken = new Set<number>();
    for (const { key, value } of destination.records) {
      if (!String(key).startsWith("messages:") || !Array.isArray(value))
        continue;
      for (const m of value)
        if (Number.isSafeInteger(m?.id)) {
          taken.add(m.id);
          messages.reserve(m.id);
        }
    }
    for (const key of rows.keys()) {
      if (typeof key !== "string" || !key.startsWith("sessions:")) continue;
      for (const s of read(key.slice(9)).values()) {
        for (const m of s.messages) {
          if (taken.has(m.id)) m.id = messages.allocate(m.id);
          taken.add(m.id);
        }
      }
    }
  }

  let changed = false;
  function put(key: string, value: unknown[]) {
    const row = rows.get(key);
    if (sameJson(row?.value, value)) return;
    changed = true;
    rows.set(key, { ...row, key, value });
  }
  function writeMessages(
    id: number,
    current: MiaobiMessage[],
    previous?: MiaobiSession,
  ) {
    const key = "messages:" + id;
    if (!current.length && !rows.has(key)) return;
    const original = new Map(previous?.messages.map((m) => [m.id, m]));
    put(
      key,
      current.map((m) => {
        const old = original.get(m.id);
        const copy = message(m);
        if (!old) return { ...copy, id: messages.allocate(m.id) };
        const next = { ...old, ...copy },
          prior = message(old);
        for (const k of ["steps", "sources"] as const) {
          if (!copy[k]) delete next[k];
          else if (sameJson(copy[k], prior[k]))
            Object.assign(next, { [k]: old[k] });
        }
        return next;
      }),
    );
  }
  function save(book: Book, bookId: string) {
    if (book.miaobi === undefined) return;
    validateMiaobi(book.miaobi, book.localBookId);
    const key = "sessions:" + bookId,
      row = rows.get(key);
    if (!supported || (row && !Array.isArray(row.value))) {
      if (book.miaobi.length) throw Error("原包妙笔会话格式异常，无法安全更新");
      return;
    }
    // Pre-feature snapshots have the source ZIP but no imported chats. Missing
    // rows there do not mean the user requested a deletion.
    const original =
      book.archive?.miaobiProjected === true
        ? read(bookId)
        : new Map<number, MiaobiSession>();
    const pending = new Map(book.miaobi.map((s) => [s.id, s]));
    const output: unknown[] = [];
    for (const item of row?.value ?? []) {
      const old = original.get(item?.id);
      if (!old) {
        output.push(item);
        continue;
      }
      const local = pending.get(old.id);
      if (!local) {
        rows.delete("messages:" + old.id);
        continue;
      }
      pending.delete(old.id);
      output.push({ ...item, ...metadata(local, bookId) });
      writeMessages(old.id, local.messages, old);
    }
    for (const s of pending.values()) {
      const id = sessions.allocate(s.id);
      output.push(metadata(s, bookId, id));
      writeMessages(id, s.messages);
    }
    if (row || output.length) put(key, output);
  }
  return {
    restore,
    save,
    isolateMessages,
    changes: () => (changed ? { ...table, records: [...rows.values()] } : null),
  };
}
