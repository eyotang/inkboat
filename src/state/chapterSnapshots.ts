import {
  assignSnapshotIds,
  pendingSnapshotIds,
  chapterBatch,
} from "../exchange/chapterSnapshots";
import { emptyShelf, type Library } from "../core/library";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
type Report = { chapters: number; references: number; failed: number };
export function createChapterSnapshots(session: Session, disk: Desktop) {
  const save = disk.saveChapterSnapshots;
  let queue = Promise.resolve();
  function prepare() {
    if (!save || !session.ready()) return;
    const library = session.data();
    const missing = pendingSnapshotIds(library);
    if (missing.length) session.edit(() => assignSnapshotIds(library, missing));
  }
  function write(raw: string, onlyBook?: number) {
    const report: Report = { chapters: 0, references: 0, failed: 0 };
    if (!save) return Promise.resolve(report);
    const at = Date.now();
    const { archiveDir, copies } = session.data().preferences;
    const task = queue.then(async () => {
      const library: Library = JSON.parse(raw);
      if (emptyShelf(library)) return;
      for (const book of library.books) {
        if (onlyBook !== undefined && book.localBookId !== onlyBook) continue;
        try {
          const { batch, failed } = chapterBatch(book, at);
          report.failed += failed;
          if (!batch.chapters.length && !batch.reference) continue;
          const result: Report = JSON.parse(
            await save(archiveDir, JSON.stringify(batch), copies),
          );
          report.chapters += result.chapters;
          report.references += result.references;
          report.failed += result.failed;
        } catch {
          report.failed++;
        }
      }
    });
    queue = task.catch(() => {});
    return task.then(() => report);
  }
  function label(report: Report) {
    return save
      ? " · 砚舟备份 " +
          report.chapters +
          " 章、" +
          report.references +
          " 份资料" +
          (report.failed ? "，" + report.failed + " 项失败，待重试" : "")
      : "";
  }
  async function exit(updating = false) {
    if (
      !save ||
      !session.ready() ||
      !session.data().preferences.autoBackup ||
      session.untouched()
    )
      return true;
    prepare();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        write(JSON.stringify(session.data())).then((r) => !r.failed),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(!updating), 5000);
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  return { prepare, write, label, exit, supported: !!save };
}
