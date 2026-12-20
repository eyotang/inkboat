import { versionInRow } from "./src/exchange/versionOwner.ts";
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
import { decode, book, chapter } from "./library.ts";
import { pathToFileURL } from "node:url";

export function migrate(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN");
    const rows = (sql, ...values) => db.prepare(sql).all(...values);
    if (rows("PRAGMA quick_check")[0].quick_check !== "ok")
      throw Error("SQLite 损坏");
    const books = rows(
      "SELECT * FROM local_books WHERE deletedAt IS NULL ORDER BY id",
    ).map((row) => {
      const b = book(1);
      b.name = row.title;
      b.notes = JSON.parse(row.payload).summary ?? "";
      const id = String(row.id);
      const volumes = new Map(
        rows(
          "SELECT * FROM local_volumes WHERE bookId=? AND deletedAt IS NULL ORDER BY sortNo,id",
          id,
        ).map((v) => [String(v.id), JSON.parse(v.payload).title]),
      );
      b.chapters = [];
      const chapters = rows(
        "SELECT * FROM local_chapters WHERE bookId=? AND deletedAt IS NULL ORDER BY sortNo,id",
        id,
      );
      for (const item of chapters)
        if (!volumes.has(item.volumeId)) throw Error("缺少所属卷");
      for (const [vid, title] of volumes)
        for (const item of chapters.filter((c) => c.volumeId === vid)) {
          const c = chapter(1);
          c.volume = title;
          c.title = JSON.parse(item.payload).title;
          const drafts = rows(
            "SELECT * FROM chapter_contents WHERE bookId=? AND chapterId=?",
            id,
            item.id,
          );
          if (drafts.length !== 1) throw Error("正文缺失或存在多个用户版本");
          const draft = JSON.parse(drafts[0].payload);
          if (draft.conflict || draft.workflowPreview)
            throw Error("存在冲突或临时稿");
          c.body = draft.textContent;
          c.rich = draft.contentJson ?? null;
          c.history = rows(
            "SELECT * FROM chapter_versions WHERE chapterId=? ORDER BY createdAt DESC",
            item.id,
          ).filter((v) => versionInRow(v, id, item.id, drafts[0].userId ?? draft.userId))
            .map((v) => JSON.parse(v.payload).textContent);
          b.chapters.push(c);
        }
      if (!b.chapters.length) b.chapters.push(chapter(1));
      return b;
    });
    return decode(JSON.stringify({ books, index: 0 }));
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
  if (!src || !to) throw Error("node migrate.mjs source.sqlite new.json");
  publish(migrate(src), to);
}
