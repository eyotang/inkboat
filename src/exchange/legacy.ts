import { versionInRow } from "./versionOwner.ts";
import { book, chapter, count, decode, volumeOrder } from "../core/library.ts";
type Row = Record<string, any>;
export async function legacy(
  query: (sql: string) => Promise<Row[]>,
  source: string,
) {
  const check = await query("PRAGMA quick_check");
  if (check.length !== 1 || check[0].quick_check !== "ok")
    throw Error("数据库异常");
  const rows = async (table: string, order: string) => {
    const result: Row[] = [];
    for (;;) {
      const part = await query(
        "SELECT * FROM " +
          table +
          " ORDER BY " +
          order +
          " LIMIT 20 OFFSET " +
          result.length,
      );
      result.push(...part);
      if (part.length < 20) return result;
    }
  };
  const books = await rows("local_books", "id");
  const groups = (
    await query(
      "SELECT name FROM sqlite_schema WHERE type='table' AND name='local_book_groups'",
    )
  ).length
    ? await rows("local_book_groups", "sortNo,id")
    : [];
  const volumes = await rows("local_volumes", "sortNo,id");
  const chapters = await rows("local_chapters", "sortNo,id");
  const drafts = await rows("chapter_contents", "rowid");
  const versions = await rows("chapter_versions", "createdAt DESC,rowid");
  const same = (a: unknown, b: unknown) => String(a) === String(b);
  const result = books
    .filter((r) => r.deletedAt == null)
    .map((r) => {
      const vols = volumes.filter(
        (v) => same(v.bookId, r.id) && v.deletedAt == null,
      );
      const items = chapters.filter(
        (c) => same(c.bookId, r.id) && c.deletedAt == null,
      );
      const b = {
        ...book(1),
        name: r.title,
        originalGroup:
          JSON.parse(
            groups.find((g) =>
              same(g.id, r.groupId ?? JSON.parse(r.payload).groupId),
            )?.payload ?? "{}",
          ).title ?? "",
        originalCover: JSON.parse(r.payload).coverUrl ?? "",
        notes:
          JSON.parse(r.payload).intro ?? JSON.parse(r.payload).summary ?? "",
        volumeNames: vols.map((v) => JSON.parse(v.payload).title),
        legacy: {
          source,
          book: r,
          volumes: vols,
          groups: groups.filter((g) =>
            same(g.id, r.groupId ?? JSON.parse(r.payload).groupId),
          ),
        },
      };
      b.chapters = [];
      for (const v of vols)
        for (const row of items.filter((i) => same(i.volumeId, v.id))) {
          const records = drafts.filter(
            (d) => same(d.bookId, r.id) && same(d.chapterId, row.id),
          );
          if (records.length !== 1) throw Error("正文缺失或多版本");
          const draft = JSON.parse(records[0].payload);
          if (records[0].conflict || draft.conflict || draft.workflowPreview)
            throw Error("冲突稿");
          const history = versions.filter((h) => versionInRow(h, r.id, row.id, records[0].userId ?? draft.userId));
          const c = {
            ...chapter(1),
            volume: JSON.parse(v.payload).title,
            title: JSON.parse(row.payload).title,
            formatted:
              draft.contentJson?.type === "doc" &&
              draft.contentJson.content?.length
                ? { body: draft.textContent, doc: draft.contentJson }
                : null,
            formats: history.map((h) => {
              const v = JSON.parse(h.payload);
              return v.contentJson?.type === "doc" &&
                v.contentJson.content?.length
                ? { body: v.textContent, doc: v.contentJson }
                : null;
            }),
            body: draft.textContent,
            rich: draft.contentJson ?? null,
            history: history.map((h) => JSON.parse(h.payload).textContent),
            legacy: { chapter: row, draft: records[0], versions: history },
          };
          if (same(row.id, JSON.parse(r.payload).lastChapterId))
            b.index = b.chapters.length;
          b.chapters.push(c);
        }
      if (b.chapters.length !== items.length) throw Error("缺卷");

      return b;
    });
  return decode(JSON.stringify({ books: result, index: 0 }));
}

export function readTransfer(raw: string) {
  const input = JSON.parse(raw);
  if (input?.version !== 1 || !input.book) return decode(raw);
  const vols: Row[] = input.volumes,
    chapters: Row[] = input.chapters;
  const b = {
    ...book(1),
    originalCover: input.book.coverUrl ?? "",
    name: input.book.title,
    notes: input.book.intro ?? "",
    volumeNames: vols.map((v) => v.title),
    legacy: {
      book: { id: input.book.id, payload: JSON.stringify(input.book) },
      volumes: vols.map((v) => ({ id: v.id, payload: JSON.stringify(v) })),
      reference: input.reference,
    },
  };
  b.chapters = [];
  const extra = input.inkboat;
  if (extra?.version === 1) {
    b.cards = extra.cards;
    b.jot = extra.jot;
  }
  for (const v of vols)
    for (const item of chapters.filter(
      (x) => String(x.volumeId) === String(v.id),
    )) {
      const { contentJson, textContent, ...meta } = item;
      const c = {
        ...chapter(1),
        volume: v.title,
        title: item.title,
        body: textContent,
        rich: contentJson ?? null,
        formatted:
          contentJson?.type === "doc"
            ? { body: textContent, doc: contentJson }
            : null,
        legacy: {
          chapter: {
            id: item.id,
            volumeId: v.id,
            payload: JSON.stringify(meta),
          },
        },
      };
      if (
        item.id != null &&
        String(input.book.lastChapterId) === String(item.id)
      )
        b.index = b.chapters.length;
      if (extra?.version === 1) {
        const records = extra.versions.filter(
          (r: Row) => String(r.id) === String(item.id),
        );
        if (records.length !== 1) throw Error("历史关联异常");
        c.history = records[0].history;
        c.formats = records[0].formats;
      }
      b.chapters.push(c);
    }
  if (b.chapters.length !== chapters.length) throw Error("缺卷");

  return decode(JSON.stringify({ books: [b], index: 0 }));
}
export function compatible(b: ReturnType<typeof book>) {
  const source = (b as typeof b & { legacy?: Row }).legacy;
  const meta = JSON.parse(source?.book?.payload ?? "{}");
  const id = source?.book?.id ?? 1;
  const volumes: Row[] = (source?.volumes ?? []).map((v: Row) => ({
    ...JSON.parse(v.payload),
    id: v.id,
    bookId: String(id),
  }));
  const existing = b.chapters.map(
    (c) => (c as typeof c & { legacy?: Row }).legacy?.chapter,
  );
  const ids = new Set(existing.map((r) => String(r?.id)));
  let next = 1;
  for (const title of [
    ...(b.volumeNames ?? []),
    ...b.chapters.map((c) => c.volume),
  ]) {
    if (volumes.some((v) => v.title === title)) continue;
    while (volumes.some((v) => String(v.id) === String(next))) next++;
    volumes.push({
      id: next++,
      bookId: String(id),
      title,
      type: "volume",
      sortNo: volumes.length + 1,
    });
  }
  const order = volumeOrder(b);
  const originalOrder = volumes.map((v) => v.id);
  volumes.sort((a, b) => order.indexOf(a.title) - order.indexOf(b.title));
  if (volumes.some((v, i) => v.id !== originalOrder[i]))
    volumes.forEach((v, i) => (v.sortNo = i + 1));
  const chapters = b.chapters.map((c, i) => {
    const row = existing[i];
    while (ids.has(String(next))) next++;
    const chapterId = row?.id ?? next++;
    const volume =
      volumes.find(
        (v) => String(v.id) === String(row?.volumeId) && v.title === c.volume,
      ) ?? volumes.find((v) => v.title === c.volume)!;
    return {
      ...JSON.parse(row?.payload ?? "{}"),
      id: chapterId,
      bookId: String(id),
      volumeId: String(volume.id),
      type: "chapter",
      sortNo: i + 1,
      title: c.title,
      textContent: c.body,
      wordCount: count(c.body),
      contentJson:
        c.formatted?.body === c.body
          ? c.formatted.doc
          : {
              type: "doc",
              content: c.body.split("\n").map((text) => ({
                type: "paragraph",
                content: text ? [{ type: "text", text }] : [],
              })),
            },
    };
  });
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    book: {
      ...meta,
      ...(b.coverOverride != null ? { coverUrl: b.coverOverride } : {}),
      id,
      title: b.name,
      intro: b.notes,
      lastChapterId: chapters[b.index]?.id ?? null,
    },
    volumes,
    chapters,
    reference: source?.reference,
  };
}

// Keep v1 IDs scoped to the transfer. Extra local metadata follows exported chapter IDs.
export function singleBook(b: ReturnType<typeof book>) {
  const result = compatible(b);
  return {
    ...result,
    inkboat: {
      version: 1,
      cards: b.cards.map(({referenceId,reviewedGroup,...local})=>local),
      jot: b.jot,
      versions: result.chapters.map((chapter, i) => ({
        id: chapter.id,
        history: b.chapters[i].history,
        formats: b.chapters[i].formats,
      })),
    },
  };
}
