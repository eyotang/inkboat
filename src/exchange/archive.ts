import {paceArchive} from "./paceArchive.ts";
import {writeManuscriptStudy,restoreManuscriptStudy} from "./manuscriptStudy.ts";
import {readRanks,writeRanks,type RankBundle} from "./rankArchive.ts";
import {restoreStudies,writeStudies} from "./studyArchive.ts";
import {digest} from "./digest.ts";
export {digest} from "./digest.ts";
import {readRecordArchive,writeRecordArchive,recordFile} from "./recordArchive.ts";
import type {Invocation} from "../core/records.ts";
import {readModels,writeModels} from "./modelArchive.ts";
import type {ModelBank} from "../core/modelBank.ts";
import {readListening,listeningWriter,type ListeningSnapshot} from "./listeningArchive.ts";
import {readAppearance,writeAppearance} from "./skinArchive.ts";
import {readPromptArchive,writePromptArchive} from "./promptArchive.ts";
import type {PromptDocuments} from "../core/prompts/documents.ts";
import { restoredItems, inspectArchive } from "./archiveInspection.ts";
import {readFonts,writeFonts,type FontTransfer} from "./fontArchive.ts";
import {interfacePreferences, applyInterfacePreferences, saveInterfacePreferences} from "./interfacePreferences.ts";
import {positionSettings,positionWriter,type PositionSnapshot} from "./archivePositions.ts";
import { editorPreferences, applyEditorPreferences } from "./editorPreferences.ts";
import { readGroups, groupWriter } from "./bookGroups.ts";
import {readInspirations,saveInspirations} from "./inspirations.ts";
import {writeStats} from "./writeStats.ts";
import {chapterCounts} from "../core/wordCount.ts";
import {highlightPreferences} from "./entityHighlights.ts";
import { matchesVersion } from "./versionOwner.ts";
import { importedHistory, importedVersion } from "./chapterVersions.ts";
import { archiveSections, importRemovedSections, removedVolumeIds } from "./archiveSections.ts";
import {validateChapterLinks} from "./chapterLinks.ts";
import {readReferences,referenceWriter} from "./references.ts";
import { storyTargets } from "./stories.ts";
import { materialTargets } from "./materials.ts";
import { artistArchive } from "./artist.ts";
import { chatArchive } from "./miaobi.ts";
import { zipSync, unzipSync } from "../../vendor/codec.mjs";
import { compatible, readTransfer } from "./legacy.ts";
import { defaults, decode, emptyShelf, sameJson, type Library } from "../core/library.ts";

type Row = Record<string, any>;
type Files = Record<string, Uint8Array>;
type Book = Library["books"][number];
type Catalog = { books: Row[]; volumes: Row[]; chapters: Row[]; groups: Row[] };
type Writing = { chapters: Row[]; versions: Row[]; settings: Row[] };
const json = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value));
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
    "不是受支持的砚舟备份",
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

const chatKey = "idb/chat.json";
export function importArchive(bytes: Uint8Array, batch: string) {
  const { lib, w, files,settings,fonts,meta } = unpack(bytes);
  const artwork = artistArchive(files);
  const stats = writeStats(settings);
  const highlights=highlightPreferences(settings);
  validateChapterLinks({lib,files});
  const refs=files["idb/reference.json"]?parse(files,"idb/reference.json"):null;
  const source = digest(bytes);
  const sort = (a: Row, b: Row) =>
    a.sortNo - b.sortNo || Number(a.id) - Number(b.id);
  const active = lib.books.filter((b) => !b.deletedAt);
  const groups = readGroups(lib.groups, source, batch);
  const index=paceArchive(files);
  const books = active
    .map((b) => {
      const belongs = (v: Row) =>
        !v.deletedAt && String(v.bookId) === String(b.id);
      const volumes = lib.volumes.filter(belongs).sort(sort);
      const owners = new Map<string, Row>();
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
          owners.set(String(c.id), records[0]);
          return {
            ...c,
            textContent: records[0].textContent,
            contentJson: records[0].contentJson,
          };
        });
      const item = readTransfer(
        JSON.stringify({ version: 1, book: b, volumes, chapters }),
      ).books[0];
      restoreManuscriptStudy(b,item);
      importRemovedSections(item, b, lib.volumes, lib.chapters, w);
      item.originalGroup =
        groups.byId.get(String(b.groupId)) ?? "";
      if(refs)item.cards.push(...readReferences(refs,String(b.id),item));
      const hidden=highlights.read(String(b.id));
      if(hidden)item.dismissedHighlights=hidden;
      item.archive = { source, batch };
      artwork.restore(item, String(b.id));
      stats.read(item,String(b.id));
      for (const c of item.chapters) {
        const id = (c as any).legacy.chapter.id;
        const draft = owners.get(String(id));
        index.manuscript(b.id,id,draft,c);
        const versions = w.versions
          .filter((v) => matchesVersion(v, b.id, id, draft?.userId))
          .sort((x, y) => y.createdAt - x.createdAt);
        Object.assign(c, importedHistory(versions,draft));
      }
      return item;
    });
  const studies=restoreStudies(files,index);
  for(const project of studies.projects){
    project.archive={source,batch};
    books.push(project);
  }
  ensure(books.length, "没有可迁入的作品");
  if(studies.projects.length)for(const owner of books)if(owner.archive)owner.archive.studyProjected=true;
  const data = decode(JSON.stringify({ books, preferences: defaults, ...groups.directory, index: 0, inspirations:readInspirations(settings,{source,batch}) }));
  const { patch } = editorPreferences(settings, w.settings);
  applyEditorPreferences(data.preferences, patch);
  const listening = readListening(settings,data.books);
  if(listening.playback)Object.assign(data.preferences,listening.playback.preferences);
  const appearance = readAppearance(settings, files);
  Object.assign(data.preferences, appearance.patch);
  const ui = interfacePreferences(settings);
  applyInterfacePreferences(data.preferences,ui);
  if(stats.mode)data.preferences.wordCountMode=stats.mode;
  if(stats.targets) Object.assign(data.preferences, stats.targets);
  if (files[chatKey]) {
    const chats = chatArchive(parse(files, chatKey));
    active.forEach((owner,i)=>chats.restore(data.books[i],String(owner.id)));
  }
  return {
    data,
    studyCount:studies.projects.length,studyWarnings:studies.warnings,
    inspection: inspectArchive(meta,files),
    items: restoredItems(data.books.slice(0,active.length),files,meta),
    appearance,
    listening,
    models:readModels(settings),
    ranks:readRanks(files),
    calls:readRecordArchive(files),
    documents: readPromptArchive(files),
    fontTransfer: readFonts(fonts,files,settings,digest),
    ...positionSettings(settings),
    ...(ui ? {ui} : {}),
    ...(Object.keys(patch).length ? {editor:patch} : {}),
    ...(stats.mode?{wordCountMode:stats.mode}:{}),
    ...(stats.targets?{targets:stats.targets}:{}),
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
export function exportArchive(data: Library, original?: Uint8Array,includeLocalNotes=!original, completeSettings=false, positions?:PositionSnapshot, fontTransfer?:FontTransfer,includeFonts=true,documents?:PromptDocuments,wallpaper?:string|null,listening?:ListeningSnapshot,models?:ModelBank,calls?:Invocation[],ranks?:RankBundle) {
  ensure(!emptyShelf(data), "书架为空，请先创建或恢复作品");
  const source = data.books[data.index].archive?.source;
  ensure(
    source ? !!original && digest(original) === source : !original,
    "缺少匹配原包，取消导出",
  );
  const base = original ? unpack(original) : null;
  if(base)validateChapterLinks(base);
  const files: Files = base?.files ?? {};
  const artwork = artistArchive(files);
  const lib: Catalog = base?.lib ?? {
    groups: [],
    books: [],
    volumes: [],
    chapters: [],
  };
  const w: Writing = base?.w ?? { chapters: [], versions: [], settings: [] };
  const settings = base?.settings ?? {},
    fonts = base?.fonts ?? [];
  const stats = writeStats(settings);
  const refKey="idb/reference.json";
  const refs=files[refKey]?parse(files,refKey):{db:"ew-local-reference",store:"book-reference",keyPath:null,records:[]};
  const saveReferences=referenceWriter(refs);
  const chats = chatArchive(files[chatKey] ? parse(files, chatKey) : undefined);
  let changedRefs=false;

  const allocBook = allocator(lib.books),
    allocVol = allocator(lib.volumes),
    allocChapter = allocator(lib.chapters);
  const now = Date.now(),
    iso = new Date(now).toISOString();
  const writeGroup = groupWriter(data, lib.groups, allocator(lib.groups), iso);
  const scope=archiveScope(data);
  const selected=scope.filter(b=>!b.studySource);
  // A library migrated before project support can still carry an untouched
  // source table. Do not treat its absent projection as a user deletion.
  if(!base||scope.some(b=>b.archive?.studyProjected||b.studySource))writeStudies(files,scope.filter(b=>b.studySource));
  if (base)
    ensure(
      selected.length === lib.books.filter((x) => !x.deletedAt).length,
      "同批作品不完整，请先恢复回收站作品",
    );
  const ids = new Set<number>();
  const highlights=highlightPreferences(settings);
  const writer=positionWriter(settings,positions);
  const listener=completeSettings && listening ? listeningWriter(settings,data.preferences,listening) : undefined;
  for (const active of selected) {
    const {book: b, volumes: removedVolumes, chapters: removedChapters} = archiveSections(active);
    const transfer = compatible(b);
    const old = base
      ? lib.books.find((r) => String(r.id) === String(transfer.book.id))
      : null;
    ensure(!base || (old && !old.deletedAt), "无法定位原书");
    const id = old?.id ?? allocBook(transfer.book.id),
      bookId = String(id);
    ensure(!ids.has(Number(id)), "同一批次包含重复作品");
    ids.add(Number(id));
    chats.save(active, bookId);
    artwork.save(active, bookId);
    stats.save(active,bookId);
    highlights.save(bookId,active.dismissedHighlights);
    const listeningIds = new Map<Book["chapters"][number],number>();
    const storyChapterIds: (number|string)[] = [];
    const record = old ?? {
      ...transfer.book,
      id,
      localOnly: true,
      createTime: transfer.book.createTime || iso,
      updateTime: transfer.book.updateTime || iso,
    };
    if (!old) lib.books.push(record);
    if (b.coverOverride != null) record.coverUrl = b.coverOverride;
    writeGroup(record, b);
    if (record.title !== b.name) record.title = b.name;
    record.wordCount=active.chapters.reduce((n,c)=>n+chapterCounts(c).wordCount,0);
    record.textWordCount=active.chapters.reduce((n,c)=>n+chapterCounts(c).textWordCount,0);
    if (b.profile) {
      for (const key of ["platform", "audience", "voice", "perspective", "category", "tags", "intro", "updateTime"])
        if (Object.hasOwn(transfer.book, key)) record[key] = transfer.book[key];
    } else if ((record.intro ?? "") !== b.notes) record.intro = b.notes;
    if (!active.chapters.length && removedChapters.size) record.lastChapterId = null;
    const map = new Map<string, string>();
    const activeVolumes: string[] = [];
    const importedRemoved = removedVolumeIds(b);
    for (const v of transfer.volumes) {
      const prev = base
        ? lib.volumes.find(
            (x) =>
              String(x.bookId) === bookId &&
              String(x.id) === String(v.id) &&
              (!x.deletedAt || importedRemoved.has(String(v.id))),
          )
        : null;
      const volId = prev?.id ?? allocVol(v.id);
      map.set(String(v.id), String(volId));
      const deletedAt = removedVolumes.get(v.title);
      if (!deletedAt) activeVolumes.push(String(volId));
      if(prev && v.summary!==undefined && prev.summary!==v.summary) Object.assign(prev,{summary:v.summary,updateTime:iso});
      if (prev && (prev.title !== v.title || deletedAt || prev.deletedAt))
        Object.assign(prev, {title: v.title, updateTime: iso, ...(deletedAt || prev.deletedAt ? {deletedAt: deletedAt ?? null} : {})});
      if (!prev)
        lib.volumes.push({
          createTime: iso,
          updateTime: iso,
          ...v,
          ...(deletedAt ? {deletedAt} : {}),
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
      activeVolumes,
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
                (!x.deletedAt || (c as any).legacy.chapter.wasRemoved),
            )
          : null;
      const cid = prev?.id ?? allocChapter(row.id);
      storyChapterIds.push(cid);
      const deletedAt = removedChapters.get(c);
      if (prev && (deletedAt || prev.deletedAt)) Object.assign(prev, {deletedAt: deletedAt ?? null, updateTime: iso});
      if (!chapterOrder.has(vid)) chapterOrder.set(vid, []);
      if (!deletedAt) chapterOrder.get(vid)!.push(String(cid));
      if (i === b.index) record.lastChapterId = cid;
      const { textContent, contentJson, ...meta } = row;
      if(listener && !deletedAt) listeningIds.set(c,Number(cid));
      if (!deletedAt) writer.save(active,c,bookId,cid,contentJson);
      if (!prev)
        lib.chapters.push({
          createTime: iso,
          updateTime: iso,
          status: 0,
          isPaid: 0,
          ...meta,
          ...(deletedAt ? {deletedAt} : {}),
          id: cid,
          bookId,
          volumeId: vid,
        });
      const draft = w.chapters.find(
        (r) =>
          String(r.bookId) === bookId && Number(r.chapterId) === Number(cid),
      );
      if (!deletedAt) stats.baseline(bookId,cid,row,!prev || draft?.textContent !== textContent);
      const changed =
        !draft ||
        draft.textContent !== textContent ||
        prev?.title !== row.title ||
        !sameJson(draft.contentJson ?? null, c.formatted?.doc ?? null);
      if (prev) {
        prev.wordCount=row.wordCount;
        prev.textWordCount=row.textWordCount;
        if (String(prev.volumeId) !== vid) prev.volumeId = vid;
        if(b.prosePlan && row.workflowStatus!==undefined && prev.workflowStatus!==row.workflowStatus){
          prev.workflowStatus=row.workflowStatus;
          prev.updateTime=iso;
        }
        if(c.prosePlan&&(prev.summary!==row.summary||!sameJson(prev.planMeta??null,row.planMeta??null))){
          prev.summary=row.summary;
          if(row.planMeta!==undefined)prev.planMeta=row.planMeta;
          prev.updateTime=iso;
        }
        if (changed)
          Object.assign(prev, {
            title: row.title,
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
            remoteVersion: c.versionBase ?? 0,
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
        const info = c.versionMeta?.[j];
        const found = available.findIndex(
          (v) => v.textContent === body && sameJson(v.contentJson ?? null, doc)
            && (!info || sameJson(importedVersion(v),info)),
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
          ...(info?importedVersion(info):{}),
          source: ["remote","merged"].includes(info?.source ?? "") ? info?.source : "local",
          title: info?.title ?? c.title,
          textContent: body,
          contentJson: doc,
          remoteVersion: info?.remoteVersion ?? 0,
          remark: info?.remark ?? "砚舟",
          createdAt: info?.createdAt ?? 0,
        });
      }
    }
    writeManuscriptStudy(record,b,storyChapterIds);
    listener?.save(active,bookId,listeningIds);
    if(saveReferences(bookId,b.cards,!!old,storyTargets(b,storyChapterIds),materialTargets(b,storyChapterIds)))changedRefs=true;
    for (const [vid, order] of chapterOrder) {
      reordered(
        lib.chapters.filter((c) => String(c.volumeId) === vid && !c.deletedAt),
        order,
      );
    }
  }
  if(changedRefs)files[refKey]=json(refs);
  if(highlights.finish())delete files["local-storage.json"];
  if(saveInspirations(settings,data.inspirations,data.books[data.index].archive,includeLocalNotes))delete files["local-storage.json"];
  if(editorPreferences(settings,w.settings).save(data.preferences,completeSettings))delete files["local-storage.json"];
  if(stats.finish(data.preferences,completeSettings))delete files["local-storage.json"];
  if(completeSettings&&ranks)writeRanks(files,ranks,includeFonts);
  if(completeSettings&&calls){
    if(includeFonts)writeRecordArchive(files,calls);
    else delete files[recordFile];
  }
  if(completeSettings&&models){writeModels(settings,models);delete files["local-storage.json"];}
  if(listener){listener.finish();delete files["local-storage.json"];}
  if(writer.finish(completeSettings))delete files["local-storage.json"];
  if(saveInterfacePreferences(settings,data.preferences,completeSettings))delete files["local-storage.json"];
  if(completeSettings && wallpaper!==undefined)writeAppearance(settings,files,data.preferences,wallpaper,includeFonts);
  if(fontTransfer)writeFonts(fonts,files,settings,fontTransfer,includeFonts);
  if(documents)writePromptArchive(files,documents,includeFonts);
  artwork.finish();
  const changes = chats.changes();
  if (changes) files[chatKey] = json(changes);
  validateChapterLinks({lib,files});
  return pack({ files, lib, w, settings, fonts, meta: documents ? {...base?.meta,includesPrompts:true} : base?.meta ?? {} });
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
