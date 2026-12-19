import { signal } from "nsh";
import { binding, checkReferences, sourceBook } from "../core/provenance";
import type { Card } from "../core/cards";
import type { Library } from "../core/library";
import type { Disk } from "../persistence/ports";
import { digest, importArchive } from "../exchange/archive";
type Book = Library["books"][number];
export function createProvenance(disk: Disk, data: () => Library) {
  const epoch = signal(0),
    busy = signal(false),
    message = signal("");
  const valid = new WeakMap<Card, { owner: Book; key: string }>();
  const reason = new WeakMap<Book, string>();
  function allowed(book: Book, c: Card) {
    epoch();
    if (c.referenceId === undefined) return true;
    const verified = valid.get(c);
    return verified?.owner === book && verified.key === binding(book, c);
  }
  function pending(book: Book) {
    return book.cards.filter((c) => !allowed(book, c));
  }
  function issue(book: Book) {
    if (!pending(book).length) return "";
    return reason.get(book) ?? "原始归属尚未核实";
  }
  function updateGroup(book: Book, c: Card, change: () => void) {
    const ok = allowed(book, c);
    change();
    if (ok && c.referenceId !== undefined) {
      c.reviewedGroup = binding(book, c);
      valid.set(c, { owner: book, key: c.reviewedGroup });
    }
  }
  async function audit(lib: Library) {
    const batches = new Map<string, Book[]>();
    for (const book of [...lib.books, ...lib.trash.map((t) => t.book)]) {
      if (!book.cards.some((c) => c.referenceId !== undefined)) continue;
      for (const c of book.cards) valid.delete(c);
      const source = book.archive?.source;
      if (!source || !disk.dataDir || !/^[a-f0-9]{64}$/.test(source)) {
        reason.set(book, "缺少原包或作品来源");
        continue;
      }
      const group = batches.get(source) ?? [];
      group.push(book);
      batches.set(source, group);
    }
    epoch.set(epoch() + 1);
    for (const [source, books] of batches) {
      try {
        const bytes = await disk.readBytes(
          disk.dataDir + "/source-" + source + ".zip",
        );
        if (digest(bytes) !== source) throw Error();
        const originals = importArchive(bytes, "review").data.books;
        for (const book of books) {
          const matches = originals.filter(
            (b) => sourceBook(b) === sourceBook(book),
          );
          if (matches.length !== 1) {
            reason.set(book, "原作品编号缺失或重复");
            continue;
          }
          try {
            checkReferences(book, matches[0]);
            for (const c of book.cards)
              if (c.referenceId !== undefined)
                valid.set(c, { owner: book, key: binding(book, c) });
            reason.delete(book);
          } catch {
            reason.set(book, "作品、卡片编号或分组与原包不符");
          }
        }
      } catch (error) {
        const mapping=error instanceof Error && error.message.startsWith("时间线连线目标映射不完整");
        const missing=error instanceof Error && error.message.startsWith("时间线关联章节");
        for (const book of books)
          reason.set(book, missing?"本批时间线关联章节缺失、已删除或归属不符，请对照原 ZIP 校正后再追加":mapping?"本批时间线连线目标映射不完整，请对照原 ZIP 核查事件、连线文字和目标，在隔离库校正后再追加":"原 ZIP 缺失、校验失败或含异书分组");
      }
    }
    epoch.set(epoch() + 1);
  }
  async function retry() {
    if (busy()) return;
    busy.set(true);
    message.set("核对中");
    try {
      const lib = data();
      await audit(lib);
      message.set(
        lib.books.some((b) => pending(b).length)
          ? "仍有待核对的资料，保留原稿"
          : "在用作品资料已核对",
      );
    } finally {
      busy.set(false);
    }
  }
  const allPending = () =>
    [...data().books, ...data().trash.map((t) => t.book)].some(
      (b) => pending(b).length,
    );
  return {
    allowed,
    pending,
    issue,
    updateGroup,
    audit,
    retry,
    message,
    allPending,
  };
}
