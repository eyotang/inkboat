import { matchesVersion } from "./versionOwner.ts";
import {validateChapterLinks} from "./chapterLinks.ts";
import {readReferences,referenceWriter} from "./references.ts";
import { zipSync, unzipSync, sha256 } from "../../vendor/codec.mjs";
import { compatible, readTransfer } from "./legacy.ts";
import { decode, sameJson, type Library } from "../core/library.ts";

type Row = Record<string, any>;
type Files = Record<string, Uint8Array>;
type Book = Library["books"][number];
type Catalog = { books: Row[]; volumes: Row[]; chapters: Row[]; groups: Row[] };
type Writing = { chapters: Row[]; versions: Row[]; settings: Row[] };
const json = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value));
export const digest = (bytes: Uint8Array) =>
  Array.from(sha256(bytes), (v) => v.toString(16).padStart(2, "0")).join("");
function ensure(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why);
}
function parse(files: Files, key: string) {
  ensure(Object.hasOwn(files, key), "缺少必要文件");
  return JSON.parse(new TextDecoder().decode(files[key]));
}
function counts(lib: Catalog, w: Writing, fonts: Row[], settings: Row) {
  return {
    groups: lib.groups.length,
    books: lib.books.filter((b) => !b.deletedAt).length,
    volumes: lib.volumes.length,
    chapters: lib.chapters.filter((c) => !c.deletedAt).length,
    drafts: w.chapters.length,
    versions: w.versions.length,
    fonts: fonts.length,
    localStorageKeys: Object.keys(settings).length,
  };
}
function validate(lib: Catalog, w: Writing, fonts: Row[], settings: Row) {
  const id = (n: unknown) =>
    ["number", "string"].includes(typeof n) &&
    Number.isSafeInteger(Number(n)) &&
    Number(n) !== 0;
  for (const rows of [lib.groups, lib.books, lib.volumes, lib.chapters]) {
    ensure(
      Array.isArray(rows) &&
        rows.every((r) => id(r.id) && typeof r.title === "string") &&
        new Set(rows.map((r) => Number(r.id))).size === rows.length,
      "标识或标题异常",
    );
  }
  const books = new Set(lib.books.map((b) => String(b.id)));
  const volumes = new Map(
    lib.volumes.map((v) => [String(v.id), String(v.bookId)]),
  );
  ensure(
    lib.volumes.every((v) => books.has(String(v.bookId))) &&
      lib.chapters.every(
        (c) => volumes.get(String(c.volumeId)) === String(c.bookId),
      ),
    "卷章归属异常",
  );
  ensure(
    Array.isArray(w.chapters) &&
      w.chapters.every(
        (c) =>
          id(c.chapterId) &&
          id(c.bookId) &&
          typeof c.textContent === "string" &&
          typeof c.userId === "string",
      ),
    "正文异常",
  );
  ensure(
    Array.isArray(w.versions) &&
      w.versions.every(
        (c) =>
          id(c.chapterId) &&
          typeof c.id === "string" &&
          typeof c.textContent === "string" &&
          Number.isFinite(c.createdAt),
      ),
    "版本异常",
  );
  ensure(
    Array.isArray(w.settings) &&
      w.settings.every(
        (c) => typeof c.key === "string" && typeof c.value === "string",
      ),
    "写作设置异常",
  );
  ensure(
    settings &&
      typeof settings === "object" &&
      !Array.isArray(settings) &&
      Object.entries(settings).every(
        ([key, value]) => key.startsWith("ew-") && typeof value === "string",
      ),
    "本地设置异常",
  );
  ensure(
    Array.isArray(fonts) &&
      fonts.every(
        (f) => typeof f.id === "string" && f.id && typeof f.name === "string",
      ) &&
      new Set(fonts.map((f) => f.id)).size === fonts.length,
    "字体异常",
  );
}
function tableCount(name: string, rows: Row[]) {
  const prefixes: Record<string, string> = {
    "pi-resources": "resource:",
    "book-notes": "memory:",
    "agent-canon": "card:",
    workflow: "run:",
    breakdown: "project:",
  };
  return name === "chat"
    ? rows.reduce(
        (n, r) =>
          n +
          (String(r.key).startsWith("sessions:") && Array.isArray(r.value)
            ? r.value.length
            : 0),
        0,
      )
    : Object.hasOwn(prefixes, name)
      ? rows.filter((r) => String(r.key).startsWith(prefixes[name])).length
      : rows.length;
}
export function unpackFiles(bytes: Uint8Array) {
  const limit = 128 * 1024 * 1024;
  ensure(bytes.length >= 22 && bytes.length <= limit, "压缩包大小异常");
  const names = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, {
    filter: ({ name, size, originalSize }) => {
      ensure(
        !name.includes("\\") &&
          !name.includes("\0") &&
          !name.startsWith("/") &&
          !name.includes(":") &&
          !name
            .split("/")
            .some((p) =>
              [".", "..", "__proto__", "constructor", "prototype"].includes(p),
            ),
        "非法文件名",
      );
      ensure(!names.has(name) && names.size < 10000, "重复条目或文件过多");
      names.add(name);
      total += Math.max(originalSize, size);
      ensure(total <= limit, "展开超过 128 MiB");
      return !name.endsWith("/");
    },
  });
  return files;
}
export function unpack(bytes: Uint8Array) {
  const files = unpackFiles(bytes);
  const meta = parse(files, "manifest.json");
  ensure(
    meta.format === "ew-full-backup" && [1, 2].includes(meta.version),
    "不是受支持的易作备份",
  );
  if (meta.version === 2) {
    const list = Object.keys(files).filter((k) => k !== "manifest.json");
    ensure(
      meta.checksums &&
        Object.keys(meta.checksums).length === list.length &&
        list.every((k) => digest(files[k]) === meta.checksums[k]),
      "文件校验失败",
    );
  }
  const lib: Catalog = parse(files, "library.json"),
    w: Writing = parse(files, "writing.json"),
    fonts = parse(files, "fonts.json"),
    settings = parse(files, "local-storage.json");
  validate(lib, w, fonts, settings);
  for (const [key, value] of Object.entries(counts(lib, w, fonts, settings)))
    ensure(meta.counts?.[key] === value, "数量异常");
  for (const f of fonts)
    ensure(Object.hasOwn(files, "fonts/" + f.id), "字体缺失");
  const declared = meta.counts.idb ?? {};
  ensure(
    typeof declared === "object" && !Array.isArray(declared),
    "资料清单异常",
  );
  const tables = Object.keys(files).filter(
    (k) => k.startsWith("idb/") && k.endsWith(".json"),
  );
  if (meta.version === 2 || meta.counts.idb != null)
    ensure(tables.length === Object.keys(declared).length, "资料表集合不符");
  for (const key of Object.keys(meta.counts.idb ?? {}))
    ensure(Object.hasOwn(files, "idb/" + key + ".json"), "资料库缺失");
  for (const key of Object.keys(files).filter(
    (k) => k.startsWith("idb/") && k.endsWith(".json"),
  )) {
    const table = parse(files, key);
    ensure(
      Array.isArray(table.records) &&
        typeof table.db === "string" &&
        typeof table.store === "string",
      "资料记录异常",
    );
    const name = key.slice(4, -5);
    const rows: Row[] = table.records;
    ensure(
      rows.every(
        (r) =>
          r &&
          typeof r === "object" &&
          ["number", "string"].includes(typeof r.key) &&
          "value" in r,
      ) && new Set(rows.map((r) => JSON.stringify(r.key))).size === rows.length,
      "资料记录键异常",
    );
    const total = tableCount(name, rows);
    if (meta.version === 2 || meta.counts.idb != null)
      ensure(
        Object.hasOwn(declared, name) && declared[name] === total,
        "资料数量不符",
      );
    JSON.stringify(table.records, (_, item) => {
      if (item?.__ewBlob === true)
        ensure(
          typeof item.entry === "string" &&
            item.entry.startsWith("idb-blobs/") &&
            Object.hasOwn(files, item.entry),
          "资料附件缺失",
        );
      return item;
    });
  }
  return { files, meta, lib, w, fonts, settings };
}

export function importArchive(bytes: Uint8Array, batch: string) {
  const { lib, w, files } = unpack(bytes);
  validateChapterLinks({lib,files});
  const refs=files["idb/reference.json"]?parse(files,"idb/reference.json"):null;
  const source = digest(bytes);
  const sort = (a: Row, b: Row) =>
    a.sortNo - b.sortNo || Number(a.id) - Number(b.id);
  const books = lib.books
    .filter((b) => !b.deletedAt)
    .map((b) => {
      const belongs = (v: Row) =>
        !v.deletedAt && String(v.bookId) === String(b.id);
      const volumes = lib.volumes.filter(belongs).sort(sort);
      const owners = new Map<string, unknown>();
      const chapters = lib.chapters
        .filter(belongs)
        .sort(sort)
        .map((c) => {
          const records = w.chapters.filter(
            (d) =>
              String(d.bookId) === String(b.id) &&
              Number(d.chapterId) === Number(c.id),
          );
          ensure(
            records.length === 1 &&
              !records[0].conflict &&
              !records[0].workflowPreview,
            "正文冲突、缺失或多用户版本",
          );
          owners.set(String(c.id), records[0].userId);
          return {
            ...c,
            textContent: records[0].textContent,
            contentJson: records[0].contentJson,
          };
        });
      const item = readTransfer(
        JSON.stringify({ version: 1, book: b, volumes, chapters }),
      ).books[0];
      item.originalGroup =
        lib.groups.find((g) => String(g.id) === String(b.groupId))?.title ?? "";
      if(refs)item.cards.push(...readReferences(refs,String(b.id)));
      item.archive = { source, batch };
      for (const c of item.chapters) {
        const id = (c as any).legacy.chapter.id;
        const versions = w.versions
          .filter((v) => matchesVersion(v, b.id, id, owners.get(String(id))))
          .sort((x, y) => y.createdAt - x.createdAt);
        c.history = versions.map((v) => v.textContent);
        c.formats = versions.map((v) =>
          v.contentJson?.type === "doc"
            ? { body: v.textContent, doc: v.contentJson }
            : null,
        );
      }
      return item;
    });
  ensure(books.length, "没有可迁入的作品");
  return {
    data: decode(JSON.stringify({ books, index: 0 })),
    source,
    entries: Object.keys(files).length,
  };
}

function allocator(rows: Row[]) {
  const used = new Set(rows.map((r) => Number(r.id)));
  let next = 1;
  return (preferred?: unknown) => {
    let id = Number(preferred);
    if (!Number.isSafeInteger(id) || !id || used.has(id)) {
      while (used.has(next)) next++;
      id = next++;
    }
    used.add(id);
    return id;
  };
}
export function archiveScope(data: Library) {
  const active = data.books[data.index].archive;
  return data.books.filter((b) =>
    active
      ? b.archive?.batch === active.batch && b.archive?.source === active.source
      : !b.archive,
  );
}
export function exportArchive(data: Library, original?: Uint8Array) {
  const source = data.books[data.index].archive?.source;
  ensure(
    source ? !!original && digest(original) === source : !original,
    "缺少匹配原包，取消导出",
  );
  const base = original ? unpack(original) : null;
  if(base)validateChapterLinks(base);
  const files: Files = base?.files ?? {};
  const lib: Catalog = base?.lib ?? {
    groups: [],
    books: [],
    volumes: [],
    chapters: [],
  };
  const w: Writing = base?.w ?? { chapters: [], versions: [], settings: [] };
  const settings = base?.settings ?? {},
    fonts = base?.fonts ?? [];
  const refKey="idb/reference.json";
  const refs=files[refKey]?parse(files,refKey):{db:"ew-local-reference",store:"book-reference",keyPath:null,records:[]};
  const saveReferences=referenceWriter(refs);
  let changedRefs=false;
  const allocGroup = allocator(lib.groups),
    groupMap = new Map<string, number>();
  const allocBook = allocator(lib.books),
    allocVol = allocator(lib.volumes),
    allocChapter = allocator(lib.chapters);
  const now = Date.now(),
    iso = new Date(now).toISOString();
  const selected = archiveScope(data);
  if (base)
    ensure(
      selected.length === lib.books.filter((x) => !x.deletedAt).length,
      "同批作品不完整，请先恢复回收站作品",
    );
  const ids = new Set<number>();
  for (const b of selected) {
    const transfer = compatible(b);
    const old = base
      ? lib.books.find((r) => String(r.id) === String(transfer.book.id))
      : null;
    ensure(!base || (old && !old.deletedAt), "无法定位原书");
    const id = old?.id ?? allocBook(transfer.book.id),
      bookId = String(id);
    ensure(!ids.has(Number(id)), "同一批次包含重复作品");
    ids.add(Number(id));
    if(saveReferences(bookId,b.cards,!!old))changedRefs=true;
    const record = old ?? {
      ...transfer.book,
      id,
      localOnly: true,
      createTime: iso,
      updateTime: iso,
    };
    if (!old) {
      const legacy = (b as Book & { legacy?: Row }).legacy;
      for (const group of legacy?.groups ?? []) {
        const groupKey = JSON.stringify([legacy?.source, group.id]);
        if (!groupMap.has(groupKey)) {
          const key = allocGroup(group.id);
          groupMap.set(groupKey, key);
          lib.groups.push({ ...JSON.parse(group.payload), id: key });
        }
        record.groupId = String(groupMap.get(groupKey));
      }
      lib.books.push(record);
    }
    if (b.coverOverride != null) record.coverUrl = b.coverOverride;
    if (b.groupOverride != null) {
      const title = b.groupOverride;
      let group = lib.groups.find((g) => g.title === title && !g.deletedAt);
      if (title && !group) {
        group = {
          id: allocGroup(),
          title,
          sortNo: lib.groups.length,
          createTime: iso,
          updateTime: iso,
        };
        lib.groups.push(group);
      }
      record.groupId = title ? String(group!.id) : null;
    }
    if (record.title !== b.name) record.title = b.name;
    if ((record.intro ?? "") !== b.notes) record.intro = b.notes;
    const map = new Map<string, string>();
    for (const v of transfer.volumes) {
      const prev = base
        ? lib.volumes.find(
            (x) =>
              String(x.bookId) === bookId &&
              String(x.id) === String(v.id) &&
              !x.deletedAt,
          )
        : null;
      const volId = prev?.id ?? allocVol(v.id);
      map.set(String(v.id), String(volId));
      if (!prev)
        lib.volumes.push({
          createTime: iso,
          updateTime: iso,
          ...v,
          id: volId,
          bookId,
        });
    }
    const reordered = (records: Row[], ordered: string[]) => {
      const sorted = records
        .slice()
        .sort((a, b) => a.sortNo - b.sortNo || Number(a.id) - Number(b.id));
      if (sorted.some((r, i) => ordered[i] !== String(r.id)))
        records.forEach((r) => {
          r.sortNo = ordered.indexOf(String(r.id)) + 1;
        });
    };
    reordered(
      lib.volumes.filter((v) => String(v.bookId) === bookId && !v.deletedAt),
      [...map.values()],
    );
    const chapterOrder = new Map<string, string[]>();
    for (const [i, row] of transfer.chapters.entries()) {
      const c = b.chapters[i],
        vid = map.get(String(row.volumeId));
      ensure(vid, "缺少卷");
      const prev =
        base && (c as any).legacy?.chapter
          ? lib.chapters.find(
              (x) =>
                String(x.bookId) === bookId &&
                String(x.id) === String(row.id) &&
                !x.deletedAt,
            )
          : null;
      const cid = prev?.id ?? allocChapter(row.id);
      if (!chapterOrder.has(vid)) chapterOrder.set(vid, []);
      chapterOrder.get(vid)!.push(String(cid));
      if (i === b.index) record.lastChapterId = cid;
      const { textContent, contentJson, ...meta } = row;
      if (!prev)
        lib.chapters.push({
          createTime: iso,
          updateTime: iso,
          status: 0,
          isPaid: 0,
          ...meta,
          id: cid,
          bookId,
          volumeId: vid,
        });
      const draft = w.chapters.find(
        (r) =>
          String(r.bookId) === bookId && Number(r.chapterId) === Number(cid),
      );
      const changed =
        !draft ||
        draft.textContent !== textContent ||
        prev?.title !== row.title ||
        !sameJson(draft.contentJson ?? null, c.formatted?.doc ?? null);
      if (prev) {
        if (String(prev.volumeId) !== vid) prev.volumeId = vid;
        if (changed)
          Object.assign(prev, {
            title: row.title,
            wordCount: row.wordCount,
            updateTime: iso,
          });
      }
      if (changed) {
        const patch = {
          title: row.title,
          textContent,
          contentJson,
          updatedAt: now,
          localVersion: (draft?.localVersion ?? 0) + 1,
          dirty: true,
        };
        if (draft) Object.assign(draft, patch);
        else
          w.chapters.push({
            ...patch,
            userId: "guest",
            bookId,
            chapterId: cid,
            storageKey: "guest:" + bookId + ":" + cid,
            remoteVersion: 0,
            baseRemoteVersion: 0,
            baseTitle: "",
            baseTextContent: "",
            baseContentJson: null,
            conflict: false,
            localOnly: true,
          });
      }
      const existing = w.versions.filter(
        (v) => matchesVersion(v, bookId, cid, draft?.userId ?? "guest"),
      );
      const available = existing.slice();
      for (const [j, body] of c.history.entries()) {
        const doc = c.formats?.[j]?.doc ?? null;
        const found = available.findIndex(
          (v) => v.textContent === body && sameJson(v.contentJson ?? null, doc),
        );
        if (found !== -1) {
          available.splice(found, 1);
          continue;
        }
        const userId = draft?.userId ?? "guest";
        w.versions.push({
          id: [userId, bookId, cid, "local", now, j].join(":"),
          bookId,
          chapterId: cid,
          userId,
          source: "local",
          title: c.title,
          textContent: body,
          contentJson: doc,
          remoteVersion: 0,
          remark: "砚舟",
          createdAt: now - j,
        });
      }
    }
    for (const [vid, order] of chapterOrder) {
      reordered(
        lib.chapters.filter((c) => String(c.volumeId) === vid && !c.deletedAt),
        order,
      );
    }
  }
  if(changedRefs)files[refKey]=json(refs);
  validateChapterLinks({lib,files});
  return pack({ files, lib, w, settings, fonts, meta: base?.meta ?? {} });
}
export function pack({
  files,
  lib,
  w,
  settings,
  fonts,
  meta,
}: ReturnType<typeof unpack>) {
  const iso = new Date().toISOString();
  const idb = Object.fromEntries(
    Object.keys(files)
      .filter((k) => k.startsWith("idb/") && k.endsWith(".json"))
      .map((k) => {
        const name = k.slice(4, -5);
        return [name, tableCount(name, parse(files, k).records)];
      }),
  );
  validate(lib, w, fonts, settings);
  files["library.json"] = json(lib);
  files["writing.json"] = json(w);
  files["local-storage.json"] ??= json(settings);
  files["fonts.json"] ??= json(fonts);
  const checksums = Object.fromEntries(
    Object.entries(files)
      .filter(([name]) => name !== "manifest.json")
      .map(([name, bytes]) => [name, digest(bytes)]),
  );
  files["manifest.json"] = json({
    appVersion: "InkBoat",
    platform: "macos",
    includesPrompts: false,
    ...meta,
    format: "ew-full-backup",
    version: 2,
    createdAt: iso,
    checksums,
    counts: { ...meta.counts, idb, ...counts(lib, w, fonts, settings) },
  });
  const packed = zipSync(files, { level: 1 });
  unpack(packed);
  return packed;
}
