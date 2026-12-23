import { databasePayload as payload, blankDraft } from "./databaseRows.ts";
import {wordCounts} from "../core/wordCount.ts";
import { pack, unpack } from "./archive.ts";
import { readRecords, writeRecords } from "./desktopRecords.ts";
type Row = Record<string, any>;
type Query = (sql: string) => Promise<Row[]>;

// These ten tables are checked by storage_migration::check_schema before
// The reference implementation can open a database. It builds its own derived search index.
const schema = {
  local_books:
    "id INTEGER PRIMARY KEY,payload TEXT NOT NULL,title TEXT NOT NULL,groupId TEXT,mergeStatus TEXT NOT NULL,deletedAt TEXT,updateTime TEXT NOT NULL",
  local_book_groups:
    "id INTEGER PRIMARY KEY,payload TEXT NOT NULL,deletedAt TEXT,sortNo INTEGER NOT NULL",
  local_volumes:
    "id INTEGER PRIMARY KEY,bookId TEXT NOT NULL,payload TEXT NOT NULL,deletedAt TEXT,sortNo INTEGER NOT NULL",
  local_chapters:
    "id INTEGER PRIMARY KEY,bookId TEXT NOT NULL,volumeId TEXT NOT NULL,payload TEXT NOT NULL,deletedAt TEXT,sortNo INTEGER NOT NULL",
  chapter_contents:
    "storageKey TEXT PRIMARY KEY,userId TEXT NOT NULL,bookId TEXT NOT NULL,chapterId INTEGER NOT NULL,payload TEXT NOT NULL,dirty INTEGER NOT NULL DEFAULT 0,conflict INTEGER NOT NULL DEFAULT 0,updatedAt INTEGER NOT NULL,lastBackedUpAt INTEGER NOT NULL DEFAULT 0,wordCount INTEGER NOT NULL DEFAULT 0,textWordCount INTEGER",
  chapter_versions:
    "id TEXT PRIMARY KEY,payload TEXT NOT NULL,chapterId INTEGER NOT NULL,createdAt INTEGER NOT NULL",
  sync_settings: "key TEXT PRIMARY KEY,value TEXT NOT NULL",
  desktop_records:
    "namespace TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(namespace,key)",
  desktop_meta: "key TEXT PRIMARY KEY,value TEXT NOT NULL",
  desktop_migration_stage:
    "namespace TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(namespace,key)",
};
type Table = keyof typeof schema;
type Tables = Record<Table, Row[]>;
const names = Object.keys(schema) as Table[];
const columns = (name: Table) =>
  schema[name]
    .split(",PRIMARY KEY")[0]
    .split(",")
    .map((s) => s.split(" ")[0]);
function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why);
}
function draftKey(v: Row) {
  return [v.userId, v.bookId, v.chapterId].join(":");
}

async function readTables(query: Query) {
  const checkup = await query("PRAGMA quick_check");
  check(checkup.length === 1 && checkup[0].quick_check === "ok", "数据库损坏");
  const actual = (
    await query(
      "SELECT name FROM sqlite_schema WHERE type='table' AND sql NOT LIKE 'CREATE VIRTUAL TABLE%'",
    )
  ).map((r) => r.name);
  check(
    names.every((n) => actual.includes(n)),
    "新版数据库结构不完整",
  );
  const tables = {} as Tables;
  for (const name of names) {
    const rows: Row[] = [];
    // NSH's run() bounds each stream at 8 MiB. Reduce page size when
    // reading unusually large drafts without dropping any rows.
    let page = 64;
    for (;;) {
      let next: Row[];
      try {
        next = await query(
          "SELECT " +
            columns(name).join(",") +
            " FROM " +
            name +
            " ORDER BY rowid LIMIT " +
            page +
            " OFFSET " +
            rows.length,
        );
      } catch (error) {
        if (
          page === 1 ||
          (error as any)?.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
        )
          throw error;
        page /= 2;
        continue;
      }
      rows.push(...next);
      if (next.length < page) break;
    }
    tables[name] = rows;
  }
  const version = tables.desktop_meta.find(
    (r) => r.key === "storage-schema-version",
  )?.value;
  const marker = tables.desktop_meta.find(
    (r) => r.key === "browser-migration-v1",
  )?.value;
  check(
    version === "1" &&
      marker === "complete" &&
      tables.desktop_migration_stage.length === 0,
    "请先在源应用完成数据迁移，或升级至兼容版本",
  );
  if (actual.includes("desktop_migrations")) {
    const receipts = await query("SELECT receipt FROM desktop_migrations");
    check(
      receipts.length <= 1 &&
        receipts.every((r) => JSON.parse(r.receipt).status === "complete"),
      "源数据库迁移尚未完成",
    );
  }
  return tables;
}
export async function readDatabase(
  query: Query,
  assets: Record<string, Uint8Array> = {},
) {
  const db = await readTables(query);
  const lib = {
    groups: db.local_book_groups.map(payload),
    books: db.local_books.map(payload),
    volumes: db.local_volumes.map(payload),
    chapters: db.local_chapters.map(payload),
  };
  const w = {
    chapters: db.chapter_contents.map((r): Row => {
      const v = payload(r);
      check(
        r.storageKey === draftKey(r) && !r.conflict && !v.conflict,
        "正文冲突或存储键异常",
      );
      return {
        ...v,
        dirty: !!r.dirty,
        updatedAt: r.updatedAt,
        lastBackedUpAt: r.lastBackedUpAt,
      };
    }),
    versions: db.chapter_versions.map(payload),
    settings: db.sync_settings,
  };
  // createLocalChapter persists only the catalog until the first edit.
  // Match writing_records::chapter for untouched zero-word entries.
  const bookById = new Map(lib.books.map((b) => [String(b.id), b]));
  const owners = new Set(w.chapters.map((c) => String(c.chapterId)));
  let blank = 0;
  for (const c of lib.chapters) {
    const book = bookById.get(c.bookId);
    if (!book || book.deletedAt || c.deletedAt || owners.has(String(c.id)))
      continue;
    w.chapters.push(blankDraft(book,c));
    blank++;
  }
  const { files, fonts, settings, skipped } = readRecords(
    db.desktop_records,
    lib.books,
    assets,
  );
  return {
    bytes: pack({ lib, w, files, fonts, settings, meta: {} }),
    skipped,
    blank,
    records: db.desktop_records.length - skipped,
  };
}

function project(v: Row, keys: string[]) {
  const row: Row = { payload: JSON.stringify(v) };
  for (const k of keys) row[k] = v[k] ?? null;
  return row;
}
function fields(v: Row) {
  const createTime = v.createTime || new Date().toISOString();
  return {
    ...v,
    id: Number(v.id),
    createTime,
    updateTime: v.updateTime || createTime,
    deletedAt: v.deletedAt || null,
    sortNo: Number(v.sortNo ?? 0),
  };
}
export function prepareDatabase(bytes: Uint8Array) {
  const archive = unpack(bytes);
  const { lib, w } = archive;
  const { assets, rows } = writeRecords(archive);
  const chapters = new Map<string, Row>();
  const drafts = w.chapters.map((item) => {
    const v: Row = {
      localVersion: 0,
      remoteVersion: 0,
      baseRemoteVersion: 0,
      baseTextContent: "",
      baseTitle: "",
      baseContentJson: null,
      title: "",
      contentJson: null,
      workflowPreview: false,
      localOnly: true,
      ...item,
      userId: String(item.userId),
      bookId: String(item.bookId),
      chapterId: Number(item.chapterId),
      dirty: !!item.dirty,
      conflict: !!item.conflict,
      updatedAt: Number(item.updatedAt || Date.now()),
      lastBackedUpAt: Number(item.lastBackedUpAt || 0),
    };
    v.storageKey = draftKey(v);
    check(
      !v.conflict && !v.workflowPreview && !chapters.has(String(v.chapterId)),
      "正文冲突、预览稿或多用户版本",
    );
    chapters.set(String(v.chapterId), v);
    return {
      ...project(v, [
        "storageKey",
        "userId",
        "bookId",
        "chapterId",
        "updatedAt",
        "lastBackedUpAt",
      ]),
      dirty: Number(v.dirty),
      conflict: Number(v.conflict),
      ...wordCounts(v.textContent),
    };
  });
  const totals = new Map<
    string,
    { wordCount: number; textWordCount: number; chapterCount: number }
  >();
  const removed = new Set(
    lib.volumes.filter((v) => v.deletedAt).map((v) => String(v.id)),
  );
  const catalog = lib.chapters.map((item) => {
    const draft = chapters.get(String(item.id));
    const bookId = String(item.bookId);
    check(!draft || bookId === draft.bookId, "正文与目录归属不符");
    const counts = draft
      ? wordCounts(draft.textContent)
      : {
          wordCount: item.wordCount ?? 0,
          textWordCount: item.textWordCount ?? 0,
        };
    if (!item.deletedAt && !removed.has(String(item.volumeId))) {
      const sum = totals.get(bookId) ?? {
        wordCount: 0,
        textWordCount: 0,
        chapterCount: 0,
      };
      sum.wordCount += counts.wordCount;
      sum.textWordCount += counts.textWordCount;
      sum.chapterCount++;
      totals.set(bookId, sum);
    }
    return project(
      {
        summary: "",
        status: 0,
        isPaid: 0,
        planMeta: null,
        workflowStatus: null,
        ...fields(item),
        type: "chapter",
        bookId,
        volumeId: String(item.volumeId),
        ...counts,
      },
      ["id", "bookId", "volumeId", "deletedAt", "sortNo"],
    );
  });
  const books = lib.books.map((item) => {
    const { sortNo, ...base } = fields(item);
    return project(
      {
        intro: "",
        globalInstruction: null,
        coverUrl: "",
        category: "",
        tags: [],
        platform: "",
        perspective: "",
        audience: "",
        status: 0,
        visibility: 0,
        authorId: "guest",
        localOnly: true,
        remoteBookId: null,
        mergedAt: null,
        ownerUserId: null,
        ...base,
        groupId:
          item.groupId == null || item.groupId === ""
            ? null
            : String(item.groupId),
        mergeStatus: item.mergeStatus || "local",
        ...(totals.get(String(item.id)) ?? {
          wordCount: 0,
          textWordCount: 0,
          chapterCount: 0,
        }),
      },
      ["id", "title", "groupId", "mergeStatus", "deletedAt", "updateTime"],
    );
  });
  const tables: Tables = {
    local_books: books,
    local_book_groups: lib.groups.map((item) =>
      project({ authorId: "guest", localOnly: true, ...fields(item) }, [
        "id",
        "deletedAt",
        "sortNo",
      ]),
    ),
    local_volumes: lib.volumes.map((item) =>
      project(
        {
          summary: "",
          planMeta: null,
          ...fields(item),
          type: "volume",
          bookId: String(item.bookId),
        },
        ["id", "bookId", "deletedAt", "sortNo"],
      ),
    ),
    local_chapters: catalog,
    chapter_contents: drafts,
    chapter_versions: w.versions.map((item) =>
      project({ ...item, chapterId: Number(item.chapterId) }, [
        "id",
        "chapterId",
        "createdAt",
      ]),
    ),
    sync_settings: w.settings.map(({ key, value }) => {
      if (!key.startsWith("bookWordCounts:")) return { key, value };
      const map = JSON.parse(value);
      check(
        map && typeof map === "object" && !Array.isArray(map),
        "作品字数缓存格式异常",
      );
      for (const [id, sum] of totals)
        if (Object.hasOwn(map, id)) map[id] = sum.wordCount;
      return { key, value: JSON.stringify(map) };
    }),
    desktop_records: rows,
    desktop_migration_stage: [],
    // Let the upstream AdoptLegacyReceipt path generate a genuine journal.
    desktop_meta: [
      { key: "storage-schema-version", value: "1" },
      { key: "browser-migration-v1", value: "complete" },
    ],
  };
  return { assets, tables };
}
const hex = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0"),
);
function literal(value: unknown) {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isSafeInteger(value))
    return String(value);
  check(typeof value === "string" && !value.includes("\0"), "数据库列类型异常");
  // No user text (including line breaks or sqlite dot commands) enters
  // the command stream. All identifiers come from the static schema.
  const encoded = new TextEncoder().encode(value);
  let out = "";
  for (let i = 0; i < encoded.length; i += 8192)
    out += Array.from(encoded.subarray(i, i + 8192), (b) => hex[b]).join("");
  return "CAST(X'" + out + "' AS TEXT)";
}
export function* databaseStatements(tables: Tables) {
  yield "PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE;\n";
  for (const name of names) {
    yield "CREATE TABLE " + name + "(" + schema[name] + ");\n";
    const keys = columns(name);
    for (const row of tables[name]) {
      yield "INSERT INTO " +
        name +
        " VALUES(" +
        keys.map((key) => literal(row[key])).join(",") +
        ");\n";
    }
  }
  yield "CREATE INDEX idx_chapter_contents_book_chapter_owner ON chapter_contents(bookId,chapterId,userId); COMMIT;\n";
}
export async function verifyDatabase(query: Query, expected: Tables) {
  const actual = await readTables(query);
  for (const name of names) {
    const keys = columns(name);
    const values = (r: Row) => JSON.stringify(keys.map((k) => r[k]));
    const set = new Set(expected[name].map(values));
    check(
      actual[name].length === expected[name].length &&
        actual[name].every((row) => set.delete(values(row))) &&
        !set.size,
      "逐行回读不一致，未生成可用数据库",
    );
  }
}
