import { signal } from "nsh";
import {
  previewFolder,
  recoveredBook,
  type FolderBook,
} from "../exchange/folderRestore";
export function createFolderRestore(
  scan: (() => Promise<string>) | undefined,
  append: (raw: string) => Promise<void>,
) {
  const preview = signal<ReturnType<typeof previewFolder> | null>(null),
    selected = signal<string[]>([]),
    expanded = signal(""),
    confirm = signal(false),
    restoring = signal(false),
    done = signal<string[]>([]),
    errors = signal<{ id: string; message: string }[]>([]);
  function clear() {
    preview.set(null);
    selected.set([]);
    expanded.set("");
    confirm.set(false);
    done.set([]);
    errors.set([]);
  }
  async function pick() {
    if (!scan) return;
    const raw = await scan();
    if (!raw) return;
    const result = previewFolder(JSON.parse(raw));
    clear();
    preview.set(result);
    selected.set(result.books.map((b) => b.id));
  }
  const available = () =>
    preview()?.books.filter((b) => !done().includes(b.id)) ?? [];
  function toggle(id?: string) {
    if (confirm()) return;
    const ids = selected();
    selected.set(
      id === undefined
        ? ids.length === available().length
          ? []
          : available().map((b) => b.id)
        : ids.includes(id)
          ? ids.filter((k) => k !== id)
          : [...ids, id],
    );
  }
  async function restore() {
    if (!selected().length) return;
    if (!confirm()) {
      confirm.set(true);
      return;
    }
    if (restoring()) return;
    restoring.set(true);
    try {
      for (const book of available().filter((b: FolderBook) =>
        selected().includes(b.id),
      )) {
        errors.set(errors().filter((e) => e.id !== book.id));
        try {
          const copy = recoveredBook(book);
          await append(JSON.stringify({ books: [copy], index: 0 }));
          done.set([...done(), book.id]);
          selected.set(selected().filter((id) => id !== book.id));
        } catch (err) {
          errors.set([
            ...errors(),
            {
              id: book.id,
              message:
                err instanceof Error && err.message
                  ? err.message
                  : "请检查卷章和参考资料关联",
            },
          ]);
        }
      }
    } finally {
      confirm.set(false);
      restoring.set(false);
    }
  }
  return {
    restoring,
    supported: !!scan,
    preview,
    selected,
    expanded,
    confirm,
    done,
    errors,
    available,
    clear,
    pick,
    toggle,
    restore,
  };
}
