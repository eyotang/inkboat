import { legacyLibrary } from "../src/exchange/legacy.ts";
import { DatabaseSync } from "node:sqlite";
import {
  readFileSync,
  writeFileSync,
  linkSync,
  unlinkSync,
  openSync,
  fsyncSync,
  closeSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { decode } from "../src/core/library.ts";
import { pathToFileURL } from "node:url";

export function migrate(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN");
    const rows = (sql, ...values) => db.prepare(sql).all(...values);
    if (rows("PRAGMA quick_check")[0].quick_check !== "ok")
      throw Error("SQLite 损坏");
    return legacyLibrary(
      {
        books: rows("SELECT * FROM local_books ORDER BY id"),
        groups: rows(
          "SELECT name FROM sqlite_schema WHERE type='table' AND name='local_book_groups'",
        ).length
          ? rows("SELECT * FROM local_book_groups ORDER BY sortNo,id")
          : [],
        volumes: rows("SELECT * FROM local_volumes ORDER BY sortNo,id"),
        chapters: rows("SELECT * FROM local_chapters ORDER BY sortNo,id"),
        drafts: rows("SELECT * FROM chapter_contents ORDER BY rowid"),
        versions: rows(
          "SELECT * FROM chapter_versions ORDER BY createdAt DESC,rowid",
        ),
      },
      "sqlite",
    );
  } finally {
    db.close();
  }
}
export function publish(data, to) {
  const tmp = to + "." + randomUUID();
  const fd = openSync(tmp, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, JSON.stringify(data));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    decode(readFileSync(tmp, "utf8"));
    linkSync(tmp, to);
  } finally {
    unlinkSync(tmp);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , src, to] = process.argv;
  if (!src || !to) throw Error("node scripts/migrate.mjs source.sqlite new.json");
  publish(migrate(src), to);
}
