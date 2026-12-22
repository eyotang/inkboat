import {
  orderedArtist,
  validateArtist,
  type ArtistImage,
} from "../core/artist.ts";
import { encodeArtistImage, decodeArtistImage } from "../core/artistImage.ts";
import type { Library } from "../core/library.ts";

type Book = Library["books"][number];
type Files = Record<string, Uint8Array>;
type Row = { key: number | string; value: Record<string, any> };
type Table = { db: string; store: string; keyPath: string; records: Row[] };
const key = "idb/ai-images.json",
  directory = "idb-blobs/ai-images/";
const spec = { db: "ew-local-ai-images", store: "images", keyPath: "id" };
const read = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

function fields(item: ArtistImage) {
  return {
    scene: item.scene,
    title: item.title ?? "",
    prompt: item.prompt ?? "",
    negativePrompt: item.negativePrompt ?? "",
    style: item.style ?? "",
    size: item.size ?? "",
    quality: item.quality ?? "",
    modelCode: item.modelCode ?? "",
    modelName: item.modelName ?? "",
    createTime: item.createTime,
  };
}
function path(blob: any) {
  if (
    blob?.__ewBlob === true &&
    typeof blob.entry === "string" &&
    /^idb-blobs\/ai-images\/\d+$/.test(blob.entry)
  )
    return blob.entry as string;
}
// Leave inaccessible assets inside the original archive. Never open a remote
// URL during import, even if an old record has no local image at all.
function project(row: Row, files: Files): ArtistImage | undefined {
  const v = row.value;
  if (
    !Number.isSafeInteger(row.key) ||
    !row.key ||
    v?.id !== row.key ||
    !Number.isSafeInteger(v.bookId) ||
    !v.bookId
  )
    return;
  const item: ArtistImage = {
    ...fields(v as ArtistImage),
    id: v.id,
    status: 0,
    imageUrl: "",
  };
  try {
    validateArtist([item]);
  } catch {
    return;
  }
  const ref = path(v.blob);
  if (ref) {
    try {
      item.imageUrl = encodeArtistImage(files[ref], v.blob.type);
      item.status = 1;
    } catch {
      /* Keep the prompt available for retry. */
    }
  }
  if (!item.status)
    item.errorMsg = v.remoteUrl
      ? "未加载旧版外链图片，可重新生成"
      : "原图不可预览，可重新生成";
  return item;
}

export function artistArchive(files: Files) {
  const table: Table = files[key]
    ? JSON.parse(read(files[key]))
    : { ...spec, records: [] };
  const known =
    table.db === spec.db &&
    table.store === spec.store &&
    table.keyPath === spec.keyPath;
  // Index the original table once. A backup can contain hundreds of books,
  // and some records have no owner or belong to a deleted title.
  const used = new Set<string>(),
    ambiguous = new Set<string>(),
    removed = new Set<string>(),
    deleted = new Set<Row>(),
    byBook = new Map<string, Row[]>();
  for (const row of table.records) {
    const k = String(row.key);
    if (used.has(k)) ambiguous.add(k);
    used.add(k);
    if (!Number.isSafeInteger(row.value?.bookId) || !row.value.bookId) continue;
    const id = String(row.value.bookId);
    const group = byBook.get(id);
    if (group) group.push(row);
    else byBook.set(id, [row]);
  }
  let changed = false,
    serial = 0,
    next = -1;
  function restore(book: Book, bookId: string) {
    if (!known || !book.archive) return;
    const rows: ArtistImage[] = [];
    for (const row of byBook.get(bookId) ?? []) {
      if (ambiguous.has(String(row.key))) continue;
      const item = project(row, files);
      if (item) rows.push(item);
    }
    if (rows.length) {
      book.artist = orderedArtist(rows, "all");
      book.archive.artistProjected = true;
    }
  }
  function attach(item: ArtistImage) {
    if (!item.status) return null;
    const { bytes, mime } = decodeArtistImage(item.imageUrl);
    while (Object.hasOwn(files, directory + serial)) serial++;
    const entry = directory + serial++;
    files[entry] = bytes;
    return { __ewBlob: true, entry, type: mime };
  }
  function save(book: Book, bookId: string) {
    if (!book.artist) return;
    if (!known) {
      if (book.artist.length) throw Error("原包画师表格式不兼容，已取消写回");
      return;
    }
    validateArtist(book.artist);
    const pending = new Map(book.artist.map((item) => [item.id, item]));
    // Only a gallery actually imported into this edition can delete rows.
    // Libraries from before this feature contain no projection of old images.
    if (book.archive?.artistProjected) {
      for (const row of byBook.get(bookId) ?? []) {
        if (ambiguous.has(String(row.key))) continue;
        const v = row.value;
        const previous = project(row, files);
        if (!previous) continue;
        const item = pending.get(previous.id);
        pending.delete(previous.id);
        const priorPath = path(v.blob);
        if (item) {
          const replaced = item.imageUrl !== previous.imageUrl;
          if (
            !replaced &&
            JSON.stringify(fields(previous)) === JSON.stringify(fields(item))
          )
            continue;
          if (replaced && priorPath) removed.add(priorPath);
          row.value = {
            ...v,
            ...fields(item),
            ...(replaced ? { blob: attach(item), remoteUrl: "" } : {}),
          };
        } else {
          deleted.add(row);
          if (priorPath) removed.add(priorPath);
        }
        changed = true;
      }
    }
    for (const item of pending.values()) {
      let id = item.id;
      if (used.has(String(id))) {
        while (used.has(String(next)) || pending.has(next)) next--;
        id = next--;
      }
      used.add(String(id));
      table.records.push({
        key: id,
        value: {
          id,
          bookId: Number(bookId),
          ...fields(item),
          blob: attach(item),
          remoteUrl: "",
        },
      });
      changed = true;
    }
  }
  function finish() {
    if (!changed) return;
    if (deleted.size)
      table.records = table.records.filter((row) => !deleted.has(row));
    files[key] = new TextEncoder().encode(JSON.stringify(table));
    if (!removed.size) return;
    // Archives merged from multiple books can share an identical attachment.
    // Retain references in other tables, including opaque future fields.
    for (const [name, bytes] of Object.entries(files)) {
      if (!name.startsWith("idb/") || !name.endsWith(".json")) continue;
      JSON.parse(read(bytes), (_, value) => {
        if (value?.__ewBlob === true) removed.delete(value.entry);
        return value;
      });
    }
    for (const entry of removed) delete files[entry];
  }
  return { restore, save, finish };
}
