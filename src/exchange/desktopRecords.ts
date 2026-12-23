import { digest, type unpack } from "./archive.ts";

// Logical stores enumerated by the reference implementation 2.1.3's full-backup-idb.ts.
// Runtime queues, Weixin logs, sessions and unrecognized namespaces stay in
// the original database. Never turn an arbitrary backup key into a service.
export const stores = {
  "pi-creation": "ew-agent-pi/creation",
  "pi-resources": "ew-pi-writing-resources/records",
  "book-notes": "ew-agent/records",
  "agent-author": "ew-agent-author/records",
  "agent-canon": "ew-agent-canon/records",
  reference: "ew-local-reference/book-reference",
  workflow: "ew-local-workflow/kv",
  chat: "ew-local-ai-chat/kv",
  "ai-records": "ew-local-ai-records/records",
  breakdown: "ew-local-breakdown/kv",
  "ai-images": "ew-local-ai-images/images",
  skin: "ew-skin-store/kv",
  rank: "ew-local-rank/kv",
} as const;
const transient = new Set([
  "ew-workflow-active-run",
  "ew-desktop-storage-startup",
  "ew-listening-diagnostics",
]);
const settingsKey = (key: unknown) =>
  typeof key === "string" && key.startsWith("ew-") && !transient.has(key);
type Row = Record<string, any>;
type Archive = ReturnType<typeof unpack>;
type Files = Archive["files"];
const fontMeta = "ew-font-store/metadata",
  fontFiles = "ew-font-store/files";
const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "font/woff": "woff",
  "font/woff2": "woff2",
};
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
export function assetPath(path: string) {
  return /^assets\/(images|fonts)\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(path);
}
function resolve(ref: Row, assets: Files) {
  const path = ref.__ewAsset;
  check(
    typeof path === "string" &&
      assetPath(path) &&
      path.split("/")[2].split(".")[0] === ref.sha256,
    "附件路径异常",
  );
  const bytes = assets[path];
  check(bytes, "附件缺失，请选择含 assets 的砚舟副本文件夹");
  check(
    ref.size === bytes.length && digest(bytes) === ref.sha256,
    "附件校验失败",
  );
  return bytes;
}
function dataUrl(ref: Row, assets: Files) {
  check(
    ref.kind === "data-url" && /^image\/[a-z0-9.+-]+$/i.test(ref.mime),
    "图片类型异常",
  );
  const bytes = resolve(ref, assets);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 4096)
    raw += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return "data:" + ref.mime + ";base64," + btoa(raw);
}
function fontId(id: unknown): asserts id is string {
  check(
    typeof id === "string" &&
      id.length > 0 &&
      !/[/\\:\0]/.test(id) &&
      ![".", "..", "__proto__", "constructor", "prototype"].includes(id),
    "字体编号异常",
  );
}
function transform(value: any, map: (ref: Row) => unknown, field: string): any {
  if (!value || typeof value !== "object") return value;
  if (Object.hasOwn(value, field)) return map(value);
  if (Array.isArray(value)) return value.map((v) => transform(v, map, field));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, transform(v, map, field)]),
  );
}
export function readRecords(rows: Row[], books: Row[], assets: Files) {
  const files: Files = {},
    settings: Record<string, string> = {},
    fonts: Row[] = [];
  const table = new Map<string, Row[]>(),
    names = new Map<string, string>(
      Object.entries(stores).map(([name, ns]) => [ns, name]),
    );
  let skipped = 0,
    assetIndex = 0;
  for (const b of books) {
    if (b.coverUrl && typeof b.coverUrl === "object")
      b.coverUrl = dataUrl(b.coverUrl, assets);
  }
  for (const row of rows) {
    const ns = row.namespace,
      name = names.get(ns);
    if (!name && !["app-settings", fontMeta, fontFiles].includes(ns)) {
      skipped++;
      continue;
    }
    const key = JSON.parse(row.key),
      value = JSON.parse(row.value);
    if (ns === "app-settings") {
      if (!settingsKey(key)) {
        skipped++;
        continue;
      }
      check(
        typeof value === "string" && !Object.hasOwn(settings, key),
        "设置记录异常",
      );
      settings[key] = value;
    } else if (ns === fontMeta) {
      fontId(key);
      check(key === value.id, "字体归属异常");
      fonts.push(value);
    } else if (ns === fontFiles) {
      fontId(key);
      check(value.kind === "buffer" && !files["fonts/" + key], "字体文件异常");
      files["fonts/" + key] = resolve(value, assets);
    } else if (name) {
      const list = table.get(name) ?? [];
      const decoded = transform(
        value,
        (ref) => {
          if (ref.kind === "data-url") return dataUrl(ref, assets);
          check(
            ref.kind === "blob" && typeof ref.mime === "string",
            "附件类型异常",
          );
          const entry = "idb-blobs/" + name + "/" + assetIndex++;
          files[entry] = resolve(ref, assets);
          return { __ewBlob: true, entry, type: ref.mime };
        },
        "__ewAsset",
      );
      list.push({ key, value: decoded });
      table.set(name, list);
    }
  }
  check(
    fonts.length ===
      Object.keys(files).filter((k) => k.startsWith("fonts/")).length,
    "字体附件与清单不符",
  );
  for (const [name, records] of table) {
    const [db, store] = stores[name as keyof typeof stores].split("/");
    files["idb/" + name + ".json"] = json({
      db,
      store,
      keyPath: ["ai-records", "ai-images"].includes(name) ? "id" : null,
      records,
    });
  }
  return { files, fonts, settings, skipped };
}

export function writeRecords({ files, settings, fonts, lib }: Archive) {
  const assets: Files = {},
    rows: Row[] = [];
  function asset(
    bytes: Uint8Array,
    kind: "buffer" | "blob" | "data-url",
    mime: string,
  ) {
    const sha256 = digest(bytes),
      ext = Object.hasOwn(extensions, mime) ? extensions[mime] : "bin";
    const path =
      "assets/" +
      (kind === "buffer" ? "fonts" : "images") +
      "/" +
      sha256 +
      "." +
      ext;
    assets[path] = bytes;
    return { __ewAsset: path, sha256, size: bytes.length, kind, mime };
  }
  function image(value: unknown) {
    if (typeof value !== "string" || !value.startsWith("data:image/"))
      return value;
    const match = /^data:(image\/[a-z0-9+.\-]+)(;base64)?,([\s\S]+)$/i.exec(
      value,
    );
    check(match, "图片数据异常");
    const bytes = match[2]
      ? Uint8Array.from(atob(match[3]), (s) => s.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(match[3]));
    check(bytes.length, "图片为空");
    return asset(bytes, "data-url", match[1]);
  }
  function add(namespace: string, key: unknown, value: unknown) {
    rows.push({
      namespace,
      key: JSON.stringify(key),
      value: JSON.stringify(value),
    });
  }
  for (const b of lib.books) {
    check(b.coverUrl == null || typeof b.coverUrl === "string", "封面格式异常");
    if (b.coverUrl) b.coverUrl = image(b.coverUrl);
  }
  for (const [key, value] of Object.entries(settings))
    if (settingsKey(key)) add("app-settings", key, value);
  for (const f of fonts) {
    fontId(f.id);
    const bytes = files["fonts/" + f.id],
      prefix = String.fromCharCode(...bytes.slice(0, 4));
    const mime =
      prefix === "OTTO"
        ? "font/otf"
        : prefix === "wOFF"
          ? "font/woff"
          : prefix === "wOF2"
            ? "font/woff2"
            : "font/ttf";
    add(fontMeta, f.id, f);
    add(fontFiles, f.id, asset(bytes, "buffer", mime));
  }
  for (const key of Object.keys(files).filter(
    (k) => k.startsWith("idb/") && k.endsWith(".json"),
  )) {
    const name = key.slice(4, -5) as keyof typeof stores;
    const t = JSON.parse(new TextDecoder().decode(files[key]));
    check(
      Object.hasOwn(stores, name) && stores[name] === t.db + "/" + t.store,
      "资料表名称与来源不符",
    );
    for (const r of t.records) {
      const value = transform(
        r.value,
        (ref) => {
          check(
            ref.__ewBlob === true &&
              typeof ref.type === "string" &&
              ref.entry.startsWith("idb-blobs/" + name + "/"),
            "附件归属异常",
          );
          return asset(files[ref.entry], "blob", ref.type);
        },
        "__ewBlob",
      );
      add(stores[name], r.key, name === "skin" ? image(value) : value);
    }
  }
  return { assets, rows };
}
