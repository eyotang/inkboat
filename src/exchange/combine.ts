import {validateChapterLinks} from "./chapterLinks.ts";
import { digest, unpack, pack, importArchive } from "./archive.ts";
import { sameJson } from "../core/library.ts";

type Row = Record<string, any>;
type Payload = ReturnType<typeof unpack>;
type Id = number | string;
const encode = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const parse = (bytes: Uint8Array) =>
  JSON.parse(new TextDecoder().decode(bytes));
function guard(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
function allocate(occupied: Id[], incoming: Id[]) {
  const used = new Set(occupied.map(Number));
  const result = new Map<number, number>();
  const reserved = new Set(incoming.map(Number));
  let next = 1;
  for (const original of reserved) {
    guard(Number.isSafeInteger(original) && original !== 0, "编号不支持");
    if (!used.has(original)) {
      result.set(original, original);
      continue;
    }
    while (used.has(next) || reserved.has(next)) next++;
    result.set(original, next++);
  }
  return (value: Id) => {
    const id = result.get(Number(value));
    if (id === undefined) return value;
    return typeof value === "string" ? String(id) : id;
  };
}
function referenceIds(value: Row): Id[] {
  return Object.values(value)
    .filter(Array.isArray)
    .flatMap((items) =>
      items.filter((v: any) => v?.id != null).map((v: any) => v.id),
    );
}
function shiftReference(value: Row, prior: Row[]) {
  const map = allocate(
    prior.flatMap((r) => referenceIds(r.value)),
    referenceIds(value),
  );
  const scalar = new Set([
    "id",
    "parentId",
    "groupId",
    "fromId",
    "toId",
    "storylineId",
    "fromNodeId",
    "toNodeId",
    "fromStorylineId",
    "toStorylineId",
    "storylineNodeId",
    "timelineEventId",
  ]);
  const lists = new Set([
    "characterIds",
    "settingIds",
    "relatedEventIds",
    "predecessorNodeIds",
    "successorNodeIds",
    "keyCharacterIds",
  ]);
  function shift(v: any): any {
    if (Array.isArray(v)) return v.map(shift);
    if (!v || typeof v !== "object" || v.__ewBlob === true) return v;
    return Object.fromEntries(
      Object.entries(v).map(([key, item]) => {
        if (
          scalar.has(key) &&
          (typeof item === "string" || typeof item === "number")
        )
          return [key, map(item)];
        if (lists.has(key) && Array.isArray(item)) return [key, item.map(map)];
        if (
          key === "characterCanvasPositions" &&
          item &&
          typeof item === "object"
        )
          return [
            key,
            Object.fromEntries(
              Object.entries(item).map(([k, pos]) => [String(map(k)), pos]),
            ),
          ];
        return [key, shift(item)];
      }),
    );
  }
  return shift(value);
}
function catalogIds(target: Payload, source: Payload) {
  const map = (name: keyof Payload["lib"]) =>
    allocate(
      target.lib[name].map((x) => x.id),
      source.lib[name].map((x) => x.id),
    );
  return {
    books: map("books"),
    chapters: map("chapters"),
    volumes: map("volumes"),
    groups: map("groups"),
  };
}
function records(pkg: Payload, name: string): Row[] {
  const file = pkg.files["idb/" + name + ".json"];
  return file ? parse(file).records : [];
}
function serviceIds(
  target: Payload,
  source: Payload,
  name: string,
  prefix: string,
) {
  const ids = (pkg: Payload) =>
    records(pkg, name).flatMap((r) => {
      const k = String(r.key);
      if (k.startsWith(prefix)) return [k.slice(prefix.length)];
      if (
        name === "chat" &&
        k.startsWith("sessions:") &&
        Array.isArray(r.value)
      )
        return r.value.map((x: Row) => x.id);
      return [];
    });
  return allocate(ids(target), ids(source));
}
function attachmentNames(target: Payload, source: Payload) {
  const paths = new Map<string, string>();
  let serial = 0;
  for (const [key, bytes] of Object.entries(source.files)) {
    if (
      [
        "library.json",
        "writing.json",
        "fonts.json",
        "local-storage.json",
        "manifest.json",
      ].includes(key) ||
      key.startsWith("idb/")
    )
      continue;
    let path = key;
    if (Object.hasOwn(target.files, path)) {
      if (digest(target.files[path]) === digest(bytes)) continue;
      guard(key.startsWith("idb-blobs/"), "附件、提示词或字体同名异内容");
      const dir = key.slice(0, key.lastIndexOf("/") + 1);
      do {
        path = dir + serial++;
      } while (
        Object.hasOwn(target.files, path) ||
        Object.hasOwn(source.files, path)
      );
      paths.set(key, path);
    }
    target.files[path] = bytes;
  }
  return paths;
}
function combineSettings(
  target: Row,
  source: Row,
  ids: ReturnType<typeof catalogIds>,
) {
  function object(v: any): Row {
    guard(v && typeof v === "object" && !Array.isArray(v), "设置结构异常");
    return v;
  }
  function put(dst: Row, key: string, v: any) {
    guard(!Object.hasOwn(dst, key) || sameJson(dst[key], v), "本地设置冲突");
    Object.defineProperty(dst, key, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  function books(dst: Row, src: Row, transform = (x: any) => x) {
    for (const [book, value] of Object.entries(object(src))) {
      guard(Number.isSafeInteger(Number(book)), "作品编号异常");
      put(dst, String(ids.books(book)), transform(value));
    }
  }
  for (const [k, v] of Object.entries(source)) {
    if (k === "ew-listening-last-book") {
      put(target, k, String(ids.books(v)));
      continue;
    }
    if (
      ![
        "ew-local-write-stats",
        "ew-writing-positions",
        "ew-listening-positions",
        "ew-listening-finished-chapters",
        "ew-writing-entity-highlight-dismissed",
      ].includes(k)
    ) {
      put(target, k, v);
      continue;
    }
    const dst = object(JSON.parse(target[k] ?? "{}")),
      src = object(JSON.parse(v));
    if (k === "ew-local-write-stats") {
      for (const [field, value] of Object.entries(src)) {
        if (field === "days") {
          const days = object((dst.days ??= {}));
          for (const [date, rows] of Object.entries(object(value))) {
            guard(/^\d{4}-\d\d-\d\d$/.test(date), "日期异常");
            books(object((days[date] ??= {})), rows);
          }
        } else if (field === "chapterBase" || field === "chapterTextBase") {
          for (const [key, n] of Object.entries(object(value))) {
            guard(/^-?\d+:-?\d+$/.test(key), "章节统计异常");
            const [b, c] = key.split(":");
            put(
              object((dst[field] ??= {})),
              ids.books(b) + ":" + ids.chapters(c),
              n,
            );
          }
        } else put(dst, field, value);
      }
    } else
      books(dst, src, (x: any) => {
        if (k === "ew-writing-positions") {
          const out = {};
          for (const [id, p] of Object.entries(object(x)))
            put(out, String(ids.chapters(id)), p);
          return out;
        }
        if (k === "ew-listening-positions") {
          const pos = { ...object(x) };
          if (pos.bookId != null) pos.bookId = ids.books(pos.bookId);
          if (pos.chapterId != null)
            pos.chapterId = ids.chapters(pos.chapterId);
          return pos;
        }
        guard(Array.isArray(x), "列表异常");
        return k === "ew-listening-finished-chapters" ? x.map(ids.chapters) : x;
      });
    target[k] = JSON.stringify(dst);
  }
}
function merge(target: Payload, source: Payload, batch: number) {
  const ids = catalogIds(target, source);
  const blobs = attachmentNames(target, source);
  const run = serviceIds(target, source, "workflow", "run:");
  const task = serviceIds(target, source, "workflow", "task:");
  const session = serviceIds(target, source, "chat", "messages:");
  const fields: Record<string, (id: Id) => Id> = {
    bookId: ids.books,
    chapterId: ids.chapters,
    volumeId: ids.volumes,
    groupId: ids.groups,
    lastChapterId: ids.chapters,
    currentChapterId: ids.chapters,
    firstChapterId: ids.chapters,
    revealChapterId: ids.chapters,
    duplicateWith: ids.chapters,
    runId: run,
    workflowRunId: run,
    taskId: task,
    activeTaskId: task,
    latestBookTaskId: task,
    latestStepTaskId: task,
    sessionId: session,
  };
  function walk(value: any, reference = false, opaque = false): any {
    if (Array.isArray(value))
      return value.map((x) => walk(x, reference, opaque));
    if (!value || typeof value !== "object") return value;
    if (value.__ewBlob === true)
      return { ...value, entry: blobs.get(value.entry) ?? value.entry };
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => {
        if (opaque) return [k, walk(v, false, true)];
        if (
          k === "contentJson" ||
          k === "baseContentJson" ||
          (reference && k === "groupId")
        )
          return [k, v];
        if (
          Object.hasOwn(fields, k) &&
          (typeof v === "number" || typeof v === "string")
        )
          return [k, fields[k](v)];
        if (Array.isArray(v) && ["chapterIds", "relatedChapterIds"].includes(k))
          return [k, v.map(ids.chapters)];
        return [k, walk(v, reference)];
      }),
    );
  }
  for (const name of ["groups", "books", "volumes", "chapters"] as const) {
    for (const row of source.lib[name])
      target.lib[name].push({ ...walk(row), id: ids[name](row.id) });
  }
  const keys = new Set(target.w.chapters.map((r) => r.storageKey));
  for (const row of source.w.chapters) {
    const next = walk(row);
    next.storageKey = [next.userId, next.bookId, next.chapterId].join(":");
    guard(!keys.has(next.storageKey), "正文键冲突");
    keys.add(next.storageKey);
    target.w.chapters.push(next);
  }
  const versions = new Set(target.w.versions.map((r) => r.id));
  for (const row of source.w.versions) {
    const next = walk(row);
    if (
      versions.has(next.id) ||
      row.bookId !== next.bookId ||
      row.chapterId !== next.chapterId
    ) {
      next.id = [
        next.userId ?? "guest",
        next.bookId,
        next.chapterId,
        next.source ?? "local",
        next.createdAt,
        batch,
        target.w.versions.length,
      ].join(":");
    }
    guard(!versions.has(next.id), "版本键冲突");
    versions.add(next.id);
    target.w.versions.push(next);
  }
  for (const setting of source.w.settings) {
    const old = target.w.settings.find((r) => r.key === setting.key);
    if (setting.key.startsWith("bookWordCounts:")) {
      const combined = old ? JSON.parse(old.value) : {};
      for (const [key, n] of Object.entries(JSON.parse(setting.value))) {
        const id = String(ids.books(key));
        guard(
          Number.isSafeInteger(Number(id)) && !Object.hasOwn(combined, id),
          "按书统计冲突",
        );
        combined[id] = n;
      }
      if (old) old.value = JSON.stringify(combined);
      else
        target.w.settings.push({ ...setting, value: JSON.stringify(combined) });
    } else if (!old) target.w.settings.push(setting);
    else guard(sameJson(old, setting), "写作设置冲突");
  }
  combineSettings(target.settings, source.settings, ids);
  for (const font of source.fonts) {
    const old = target.fonts.find((x: Row) => x.id === font.id);
    if (!old) target.fonts.push(font);
    else guard(sameJson(old, font), "字体元数据冲突");
  }
  for (const path of Object.keys(source.files).filter((k) =>
    k.startsWith("idb/"),
  )) {
    guard(path.endsWith(".json"), "资料表格式不支持");
    const name = path.slice(4, -5),
      table = parse(source.files[path]);
    const dest = target.files[path]
      ? parse(target.files[path])
      : { ...table, records: [] };
    guard(
      table.db === dest.db &&
        table.store === dest.store &&
        sameJson(table.keyPath, dest.keyPath),
      "资料表定义不一致",
    );
    const occupied = new Set(dest.records.map((r: Row) => String(r.key)));
    for (const item of table.records) {
      let key = String(item.key),
        value = walk(item.value, name === "reference");
      if (name === "reference") {
        value = shiftReference(value, dest.records);
        guard(
          source.lib.books.some((b) => String(b.id) === key),
          "参考资料缺少作品",
        );
        key = String(ids.books(key));
      } else if (name === "workflow" && /^(run|task):[-0-9]+$/.test(key)) {
        const [type, id] = key.split(":");
        const next = (type === "run" ? run : task)(Number(id));
        key = type + ":" + next;
        if (value && typeof value === "object") value.id = next;
      } else if (name === "chat" && key.startsWith("sessions:")) {
        key = "sessions:" + ids.books(key.slice(9));
        guard(Array.isArray(value), "会话数据异常");
        value = value.map((x) => ({ ...x, id: session(x.id) }));
      } else if (name === "chat" && key.startsWith("messages:")) {
        key = "messages:" + session(key.slice(9));
      } else {
        guard(name === "rank" || name === "skin", "含未支持重映射的服务记录");
        value = walk(item.value, false, true);
      }
      guard(!occupied.has(key), "服务记录冲突");
      occupied.add(key);
      dest.records.push({
        ...item,
        key: key === String(item.key) ? item.key : key,
        value,
      });
    }
    target.files[path] = encode(dest);
  }
  target.meta.includesPrompts = !!(
    target.meta.includesPrompts || source.meta.includesPrompts
  );
}
export function combineArchives(batches: Uint8Array[]) {
  guard(batches.length > 1, "请选择多个批次");
  let budget = 128 * 1024 * 1024;
  const consume = (bytes: Uint8Array) => {
    const data = unpack(bytes);
    validateChapterLinks(data);
    for (const entry of Object.values(data.files)) budget -= entry.length;
    guard(budget >= 0, "跨批展开总量超过 128 MiB");
    return data;
  };
  const target = consume(batches[0]);
  for (let i = 1; i < batches.length; i++){
    merge(target, consume(batches[i]), i);
    validateChapterLinks(target);
  }
  delete target.files["local-storage.json"];
  delete target.files["fonts.json"];
  const bytes = pack(target);
  importArchive(bytes, "verify");
  return bytes;
}
