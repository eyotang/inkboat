import { cleanup, computed, effect, signal, untracked } from "nsh";
import {
  artistExample,
  artistId,
  artistPageSize,
  artistRequest,
  artistRetry,
  orderedArtist,
  validateArtist,
  type ArtistImage,
  type ArtistRequest,
  type ArtistScene,
  type ArtistStyle,
} from "../core/artist";
import { DeclinedRequest, type Authorization } from "../core/providers";
import { exportArtist } from "../persistence/artistExport";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { createImageModels } from "./imageModels";
type Owner = ReturnType<Session["b"]>;
type ImageModels = Pick<
  ReturnType<typeof createImageModels>,
  "ready" | "resolve" | "find"
>;
type ImageServices = Pick<Services, "image">;
export function createArtist(
  session: Session,
  disk: Desktop,
  services: ImageServices,
  models: ImageModels,
  authorize?: Authorization,
) {
  const visible = signal(false),
    main = signal<"create" | "history">("create"),
    scene = signal<"character" | "world">("character"),
    name = signal(""),
    prompt = signal(""),
    negative = signal(""),
    world = signal(""),
    style = signal<ArtistStyle>("parchment"),
    model = signal("");
  const message = signal(""),
    filename = signal(""),
    loading = signal(false),
    generating = signal(false),
    regeneratingId = signal<number | null>(null),
    downloading = signal<number | "preview" | "history" | null>(null);
  const shown = signal<ArtistImage | null>(null),
    preview = () => shown()?.imageUrl ?? "",
    unsaved = signal(false);
  const filter = signal<ArtistScene | "all">("all"),
    limit = signal(artistPageSize);
  let owner: Owner | undefined,
    revision = 0,
    controller: AbortController | undefined;
  const current = () => visible() && session.ready() && session.b() === owner;
  const live = (token: number) => token === revision && current();
  const entries = computed(() => (current() ? session.b().artist : undefined));
  const ordered = computed(() => orderedArtist(entries() ?? [], filter()));
  const history = computed(() => ordered().slice(0, limit()));
  const total = () => entries()?.length ?? 0,
    filteredTotal = () => ordered().length;
  effect(() => {
    filter();
    limit.set(artistPageSize);
  });
  function more() {
    limit.set(limit() + artistPageSize);
  }
  function clearPreview() {
    shown.set(null);
    unsaved.set(false);
  }
  function cancel() {
    if (!controller) return;
    const request = controller;
    controller = undefined;
    request.abort();
    generating.set(false);
    regeneratingId.set(null);
    message.set("已取消生成");
  }
  function close() {
    revision++;
    cancel();
    visible.set(false);
    clearPreview();
    filename.set("");
    message.set("");
    downloading.set(null);
  }
  function open() {
    if (visible() || !session.ready() || session.access.actionLocked()) return;
    if (owner !== session.b()) {
      name.set("");
      prompt.set("");
      negative.set("");
      world.set("");
      style.set("parchment");
      model.set("");
    }
    owner = session.b();
    revision++;
    main.set("create");
    scene.set("character");
    filter.set("all");
    limit.set(artistPageSize);
    clearPreview();
    message.set("");
    filename.set("");
    visible.set(true);
  }
  effect(() => {
    if (visible() && (!current() || session.access.actionLocked()))
      untracked(close);
  });
  cleanup(close);
  function example() {
    if (!current() || generating()) return;
    if (scene() === "world") {
      if (!world()) world.set(artistExample.world);
    } else {
      if (!name()) name.set(artistExample.name);
      if (!prompt()) prompt.set(artistExample.prompt);
      if (!negative()) negative.set(artistExample.negative);
    }
  }
  function canReplace() {
    if (!current() || generating() || loading()) return false;
    if (unsaved()) {
      message.set("当前预览尚未保存，请先重试保存、下载或清空预览");
      return false;
    }
    return true;
  }
  function show(item: ArtistImage) {
    if (!canReplace() || !entries()?.includes(item) || !item.imageUrl) return;
    shown.set(item);
    main.set("create");
    message.set("");
  }
  // Book identity, not the selected index, also binds a cover job that
  // completes after switching books. Concurrent changes in other books
  // remain independent. Roll back only the attempted gallery write.
  const writing = new Set<Owner>();
  type Result = false | "saved" | "backup";
  async function persist(book: Owner, rows: ArtistImage[]): Promise<Result> {
    if (
      !session.ready() ||
      !session.data().books.includes(book) ||
      writing.has(book)
    )
      return false;
    const previous = book.artist;
    writing.add(book);
    try {
      if (!session.hasFiles && rows.length > (previous?.length ?? 0)) {
        // The fallback host keeps the entire primary and recovery copy in
        // limited storage. Never block a deletion that would free space.
        const data = session.data();
        const books = data.books.map((b) =>
          b === book ? { ...b, artist: rows } : b,
        );
        const json = JSON.stringify({ ...data, books });
        if (new TextEncoder().encode(json).length * 2 > 4_900_000) return false;
      }
      try {
        session.edit(() => {
          book.artist = rows;
        });
        const outcome = await session.repo.drain();
        if (outcome.primary === "saved")
          return outcome.copy === "failed" ? "backup" : "saved";
      } catch {
        /* The failed edit may already have published its array. */
      }
      if (
        book.artist === rows &&
        session.ready() &&
        (session.data().books.includes(book) ||
          session.data().trash.some((x) => x.book === book))
      ) {
        session.edit(() => {
          if (previous) book.artist = previous;
          else delete book.artist;
        });
        await session.repo.drain();
      }
      return false;
    } catch {
      return false;
    } finally {
      writing.delete(book);
    }
  }
  // A pending preview can be retried after another job has used its ID.
  function unique(book: Owner, item: ArtistImage) {
    const rows = book.artist ?? [];
    return rows.some((row) => row.id === item.id)
      ? { ...item, id: artistId(rows) }
      : item;
  }
  async function rememberCover(
    book: Owner,
    item: ArtistImage,
  ): Promise<Result> {
    if (
      item?.scene !== "cover" ||
      item.status !== 1 ||
      session.failed() ||
      !session.ready() ||
      !session.data().books.includes(book) ||
      writing.has(book)
    )
      return false;
    try {
      validateArtist([item]);
    } catch {
      return false;
    }
    return persist(book, [unique(book, { ...item }), ...(book.artist ?? [])]);
  }
  async function save(item: ArtistImage, success: string) {
    if (!current() || loading()) return;
    const book = session.b(),
      token = revision;
    loading.set(true);
    try {
      const row = unique(book, item);
      const result = await persist(book, [row, ...(book.artist ?? [])]);
      if (!live(token)) return;
      if (result) {
        if (shown() === item && row !== item) shown.set(row);
        unsaved.set(false);
        limit.set(artistPageSize);
        message.set(
          result === "backup"
            ? "已保存到主文件，副本写入失败，请重试保存"
            : success,
        );
      } else
        message.set(
          "图库保存失败，预览仍在。请下载图片或检查存储空间后重试保存",
        );
    } finally {
      loading.set(false);
    }
  }
  async function retrySave() {
    const item = shown();
    if (unsaved() && item && !generating() && !loading())
      await save(item, "已保存到历史图库");
  }
  async function run(request: ArtistRequest, source?: ArtistImage) {
    if (!canReplace() || session.access.actionLocked()) return;
    if (!request.prompt) return message.set("请先填写描述");
    if (!services.image) return message.set("当前环境不支持生成图片");
    if (session.failed()) return message.set("请先修复书库保存问题");
    const book = session.b(),
      token = revision,
      choice = model();
    const own = (controller = new AbortController());
    const active = () =>
      live(token) &&
      controller === own &&
      !own.signal.aborted &&
      !session.access.actionLocked();
    generating.set(true);
    regeneratingId.set(source?.id ?? null);
    message.set("");
    try {
      await models.ready;
      if (!active()) return;
      const code = models.resolve(choice),
        chosen = models.find(code);
      if (!code || !chosen?.enabled || (choice && choice !== code))
        return message.set("请先到模型管理添加并启用图片模型");
      const imageUrl = await services.image(code, request.prompt, {
        scene: request.scene,
        negativePrompt: request.negativePrompt || undefined,
        size: request.size || undefined,
        quality: request.quality || undefined,
        signal: own.signal,
        authorize,
        recordBook: { localBookId: book.localBookId, name: book.name },
      });
      if (!active()) return;
      const item: ArtistImage = {
        ...request,
        id: artistId(book.artist ?? []),
        modelCode: code,
        modelName: chosen.name,
        imageUrl,
        status: 1,
        createTime: new Date().toISOString(),
      };
      validateArtist([item]);
      shown.set(item);
      unsaved.set(true);
      controller = undefined;
      generating.set(false);
      regeneratingId.set(null);
      await save(item, source ? "已重新生成" : "已生成");
    } catch (e) {
      if (!active()) return;
      message.set(
        e instanceof DeclinedRequest
          ? "已取消云端请求"
          : "生成失败，请检查图片模型、输出格式和图片大小",
      );
    } finally {
      if (controller === own) {
        controller = undefined;
        generating.set(false);
        regeneratingId.set(null);
      }
    }
  }
  function generate() {
    return run(
      artistRequest(
        scene(),
        name(),
        scene() === "world" ? world() : prompt(),
        negative(),
        style(),
      ),
    );
  }
  function retry(item: ArtistImage) {
    if (!entries()?.includes(item)) return;
    if (!item.prompt.trim())
      return message.set("该记录缺少提示词，无法重新生成");
    return run(artistRetry(item), item);
  }
  async function remove(item?: ArtistImage) {
    if (!current() || loading() || generating()) return;
    const book = session.b(),
      rows = book.artist,
      token = revision;
    if (!rows?.length || (item && !rows.includes(item))) return;
    if (session.failed()) return message.set("请先修复书库保存问题");
    loading.set(true);
    try {
      const result = await persist(
        book,
        item ? rows.filter((r) => r !== item) : [],
      );
      if (!live(token)) return;
      if (!result) return message.set("图库保存失败，原记录已保留");
      if (!unsaved() && (!item || item === shown())) clearPreview();
      message.set(
        result === "backup"
          ? "主文件已更新，副本写入失败，请重试保存"
          : item
            ? "已删除"
            : "已清空历史",
      );
    } finally {
      loading.set(false);
    }
  }
  async function downloadRows(
    rows: ArtistImage[] | ArtistImage,
    key: "preview" | "history" | number,
  ) {
    if (!current() || downloading() !== null) return;
    const token = revision;
    downloading.set(key);
    filename.set("");
    message.set("");
    try {
      const path = await exportArtist(disk, rows, key === "preview");
      if (!live(token)) return;
      filename.set(path);
      message.set(key === "history" ? "导出成功" : "下载成功");
    } catch {
      if (live(token))
        message.set(
          !disk.dataDir
            ? "当前环境不支持保存文件"
            : key === "history"
              ? "导出失败"
              : "下载失败，请检查图片和存储空间",
        );
    } finally {
      if (live(token)) downloading.set(null);
    }
  }
  function download(item?: ArtistImage) {
    if (item && !entries()?.includes(item)) return;
    const target = item ?? shown();
    if (!target?.imageUrl) return;
    return downloadRows(target, item ? item.id : "preview");
  }
  function exportHistory() {
    if (history().length) return downloadRows(history(), "history");
  }
  async function reveal() {
    const path = filename(),
      token = revision;
    if (!path || !current()) return;
    try {
      await disk.reveal(path);
    } catch {
      if (live(token)) message.set("无法打开文件所在位置");
    }
  }
  return {
    visible,
    open,
    close,
    main,
    scene,
    name,
    prompt,
    negative,
    world,
    style,
    model,
    example,
    generate,
    generating,
    retry,
    regeneratingId,
    cancel,
    preview,
    show,
    clearPreview,
    unsaved,
    retrySave,
    rememberCover,
    download,
    downloading,
    filename,
    reveal,
    filter,
    history,
    total,
    filteredTotal,
    more,
    loading,
    exportHistory,
    remove,
    message,
  };
}
