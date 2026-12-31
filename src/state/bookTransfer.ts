import { computed, signal } from "nsh";
import { saveBookFile } from "../persistence/bookExport";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import { profileDefaults } from "../core/bookProfile";
import { volumeOrder } from "../core/library";
import { appendChapters, emptyImportShell } from "../core/importChapters";
import {
  type TransferBook,
  type TransferFormat,
  bookDirectory,
  selectionCount,
  bookDrop,
  parseBookText,
  exportBookText,
  exportFilename,
} from "../core/bookTransfer";
import {
  decodeBookBytes,
  parseBookJson,
  exportBookJson,
} from "../exchange/bookTransfer";

const limit = 50 * 1024 * 1024;
const tooLarge = "文件超过 50 MB，请拆分后再试";

export function createBookTransfer(session: Session, disk: Desktop) {
  let summaryText = "";
  const mode = signal<"导入作品" | "导出作品" | null>(null);
  const target = signal<TransferBook | null>(null),
    imported = signal<TransferBook | null>(null);
  const busy = signal(false),
    message = signal(""),
    warning = signal("");
  const filename = signal(""),
    format = signal<TransferFormat>("TXT"),
    split = signal(true);
  const title = signal(""),
    intro = signal(""),
    subset = signal(false);
  const selected = signal(new Set<number>()),
    output = signal(""),
    savedPath = signal("");
  const importing = () => mode() === "导入作品";
  const destination = signal<{
    book: TransferBook;
    volume: string;
    revision: number;
  } | null>(null);
  const forceVolume = signal(false),
    extractHeader = signal(false),
    hasHeader = signal(false);
  const added = signal<ReturnType<typeof appendChapters> | null>(null);
  const keepVolumes = () =>
    !!destination() && format() === "TXT" && !forceVolume();
  const reuseShell = computed(
    () => keepVolumes() && emptyImportShell(destination()!.book),
  );
  const textVolumes = signal<
    ReturnType<typeof parseBookText>["volumes"] | null
  >(null);
  const directory = computed(() => {
    const original = textVolumes();
    if (original) return original;
    const item = target();
    return item
      ? bookDirectory(
          item,
          importing() ? { wordCountMode: "all" } : session.data().preferences,
        )
      : [];
  });
  const stats = computed(() => selectionCount(directory(), selected()));
  let revision = 0,
    bytes: Uint8Array | undefined;

  function clearOutput() {
    message.set("");
    output.set("");
    savedPath.set("");
  }
  function reset() {
    textVolumes.set(null);
    target.set(null);
    added.set(null);
    hasHeader.set(false);
    imported.set(null);
    selected.set(new Set());
    subset.set(false);
    summaryText = "";
    warning.set("");
    title.set("");
    intro.set("");
    clearOutput();
  }
  function close() {
    revision++;
    destination.set(null);
    forceVolume.set(false);
    extractHeader.set(false);
    mode.set(null);
    bytes = undefined;
    filename.set("");
    busy.set(false);
    split.set(true);
    format.set("TXT");
    reset();
  }
  function all(value = true) {
    clearOutput();
    selected.set(new Set(value ? target()?.chapters.map((_, i) => i) : []));
  }
  function stage(item: TransferBook) {
    target.set(item);
    title.set(item.name);
    intro.set(item.profile?.intro ?? "");
    all();
  }
  function open(item?: TransferBook) {
    if (!session.ready() || (item && !session.data().books.includes(item)))
      return;
    close();
    mode.set(item ? "导出作品" : "导入作品");
    if (item) stage(item);
  }
  function openChapters(volume = "第一卷") {
    if (!session.ready() || busy() || session.access.structureLocked()) return;
    open();
    destination.set({
      book: session.b(),
      volume,
      revision: session.repo.current(),
    });
  }
  function selectFormat(next: TransferFormat, partial = false) {
    if (busy() || importing()) return;
    format.set(next);
    subset.set(next === "TXT" && partial);
    all();
  }
  function toggle(indices: number[]) {
    if (
      busy() ||
      (!destination() && format() !== "TXT") ||
      (!importing() && !subset())
    )
      return;
    const next = new Set(selected());
    const remove = indices.every((i) => next.has(i));
    for (const index of indices)
      if (remove) next.delete(index);
      else next.add(index);
    selected.set(next);
    clearOutput();
  }

  async function pick(drop?: { uris: string[]; links: string[] }) {
    if (!importing() || busy() || imported()) return;
    const token = ++revision;
    busy.set(true);
    clearOutput();
    try {
      let name: string, raw: Uint8Array;
      if (drop) {
        const path = bookDrop(drop.uris, drop.links);
        name = path.slice(path.lastIndexOf("/") + 1);
        if ((await disk.droppedSize(path)) > limit) throw Error(tooLarge);
        if (token !== revision) return;
        raw = await disk.readBytes(path);
      } else {
        const file = await disk.pick();
        if (!file || token !== revision) return;
        if (!file.file || !/\.(txt|json)$/i.test(file.name)) throw Error();
        if ((file.file.size ?? 0) > limit) throw Error(tooLarge);
        name = file.name;
        raw = new Uint8Array(await file.file.arrayBuffer());
      }
      if (token !== revision) return;
      if (raw.length > limit) throw Error(tooLarge);
      reset();
      bytes = raw;
      forceVolume.set(false);
      extractHeader.set(false);
      filename.set(name);
      format.set(/\.json$/i.test(name) ? "JSON" : "TXT");
      split.set(true);
    } catch (e) {
      if (token !== revision) return;
      bytes = undefined;
      reset();
      filename.set("");
      message.set(
        e instanceof Error && e.message === tooLarge
          ? tooLarge
          : "请一次选择一个本地 TXT 或单书 JSON 文件",
      );
    } finally {
      if (token === revision) busy.set(false);
    }
  }

  function preview(separate = split(), extract = extractHeader()) {
    if (!importing() || !bytes || busy() || imported()) return;
    const prior = target(),
      priorTitle = title(),
      priorIntro = intro();
    extractHeader.set(extract);
    reset();
    split.set(separate);
    try {
      const txt = format() === "TXT",
        text = decodeBookBytes(bytes, txt);
      const manuscript = txt
        ? parseBookText(filename(), text, separate, extract)
        : null;
      const parsed = manuscript ?? parseBookJson(text);
      summaryText =
        "referenceSummary" in parsed &&
        typeof parsed.referenceSummary === "string"
          ? parsed.referenceSummary
          : "";
      textVolumes.set(manuscript?.volumes ?? null);
      stage(parsed.book);
      hasHeader.set(manuscript?.hasHeader ?? false);
      if (prior && priorTitle !== prior.name) title.set(priorTitle);
      if (prior && priorIntro !== (prior.profile?.intro ?? ""))
        intro.set(priorIntro);
      warning.set(
        summaryText && destination()
          ? "仅追加章节，本次不导入参考资料。"
          : parsed.warning,
      );
    } catch {
      message.set(
        format() === "TXT"
          ? "无法读取 TXT 正文，请检查文件和编码或另存为 UTF-8"
          : "无法读取砚舟单书 JSON，请检查版本、分卷、正文和参考数据归属",
      );
    }
  }

  async function accept() {
    const source = target();
    if (!source || !importing() || imported() || busy() || !session.ready())
      return;
    if (session.failed()) {
      message.set("请先完成当前书库的保存");
      return;
    }
    if (!selected().size && (source.chapters.length || destination())) {
      message.set("请选择要导入的章节");
      return;
    }
    const summary = intro().trim() || source.profile?.intro || "";
    if (
      !destination() &&
      summary.length > 500 &&
      summary !== source.profile?.intro
    ) {
      message.set("简介不能超过 500 字符");
      return;
    }
    const token = revision;
    busy.set(true);
    message.set("正在保存作品…");
    try {
      const dest = destination();
      if (dest) {
        const { book, volume } = dest;
        if (session.access.structureLocked(book)) {
          message.set("请先暂停生成，再导入章节");
          return;
        }
        const names = volumeOrder(book);
        if (
          session.b() !== book ||
          dest.revision !== session.repo.current() ||
          (names.length && !names.includes(volume))
        ) {
          message.set("目录已变化，请重新选择目标卷");
          return;
        }
        if (book.chapters.some((c) => c.step)) {
          message.set("请先完成或跳过逐章队列");
          return;
        }
        session.edit(() => {
          added.set(
            appendChapters(
              book,
              source,
              selected(),
              keepVolumes() ? undefined : volume,
            ),
          );
        });
        imported.set(book);
        bytes = undefined;
        const saved = await session.repo.drain();
        if (token === revision)
          message.set(
            saved.primary === "saved"
              ? saved.status
              : "保存失败，新章仅在当前窗口中，请先备份",
          );
        return;
      }
      const partial = selected().size !== source.chapters.length;
      if (partial && format() !== "TXT") throw Error();
      const now = Date.now();
      const item: TransferBook = {
        ...source,
        name: title().trim() || source.name.trim() || "导入作品",
        profile: {
          ...(source.profile ?? { ...profileDefaults(), tags: [] }),
          intro: summary,
          created: source.profile?.created || now,
          updated: now,
        },
        localBookId: 0,
      };
      if (partial) {
        item.chapters = source.chapters.filter((_, i) => selected().has(i));
        item.volumeNames = directory()
          .filter((v) => v.chapters.some((c) => selected().has(c.index)))
          .map((v) => v.title);
        item.index = 0;
      }
      if (session.untouched() && !session.canChangeBook()) return;
      session.edit(() => {
        const library = session.data();
        if (session.untouched()) {
          item.localBookId = library.books[0].localBookId;
          library.books[0] = item;
        } else library.books.push(item);
      });
      imported.set(item);
      bytes = undefined;
      const result = await session.repo.drain();
      if (token !== revision) return;
      if (summaryText && result.primary === "saved")
        warning.set("参考数据已导入（" + summaryText + "）");
      message.set(
        result.primary === "saved"
          ? result.status
          : "保存失败，作品仅在当前窗口中，请先备份",
      );
    } catch {
      if (token === revision) message.set("导入异常，请核对书库保存状态");
    } finally {
      if (token === revision) busy.set(false);
    }
  }
  async function save() {
    const item = target();
    if (!item || importing() || busy() || !session.ready()) return;
    clearOutput();
    if (!session.data().books.includes(item)) {
      message.set("作品已变化，请重新选择");
      return;
    }
    if (format() === "JSON" && session.provenance.pending(item).length) {
      message.set("导出已阻止 · 请先核对旧卡来源");
      return;
    }
    if (subset() && !selected().size) {
      message.set("请选择要导出的章节");
      return;
    }
    const token = revision;
    busy.set(true);
    try {
      const raw =
        format() === "JSON"
          ? exportBookJson(item)
          : exportBookText(item, subset() ? selected() : undefined);
      const merge = subset() && selected().size > 1;
      if (!disk.dataDir) {
        filename.set(exportFilename(item.name, format(), new Date(), merge));
        output.set(raw);
        message.set("已生成文件内容，请复制后保存");
        return;
      }
      const path = await saveBookFile(
        disk,
        { name: item.name, format: format(), merge, raw },
        () => token === revision,
      );
      if (!path || token !== revision) return;
      savedPath.set(path);
      message.set("导出成功");
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      if (token === revision) message.set("导出失败，请检查书籍数据和设备空间");
    } finally {
      if (token === revision) busy.set(false);
    }
  }
  async function reveal() {
    const path = savedPath();
    if (path)
      try {
        await disk.reveal(path);
      } catch {
        if (savedPath() === path) message.set("无法定位文件，请按上方路径查找");
      }
  }
  return {
    mode,
    target,
    imported,
    busy,
    message,
    warning,
    open,
    openChapters,
    destination,
    keepVolumes,
    forceVolume,
    reuseShell,
    added,
    hasHeader,
    extractHeader,
    close,
    importing,
    pick,
    preview,
    accept,
    save,
    reveal,
    all,
    toggle,
    selectFormat,
    title,
    intro,
    filename,
    format,
    split,
    subset,
    selected,
    directory,
    stats,
    output,
    savedPath,
  };
}
