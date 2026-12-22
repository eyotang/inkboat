import { localGroupNames } from "../core/bookGroups.ts";
import type { Library } from "../core/library.ts";
type Row = Record<string, any>;
export function readGroups(rows: Row[], source: string, batch: string) {
  const groups = rows
    .filter((g) => !g.deletedAt && g.title.trim())
    .sort(
      (a, b) =>
        Number(a.sortNo || 0) - Number(b.sortNo || 0) ||
        String(a.createTime || "").localeCompare(String(b.createTime || "")) ||
        Number(a.id) - Number(b.id),
    );
  const byId = new Map(groups.map((g) => [String(g.id), g.title as string]));
  return {
    byId,
    directory: {
      groupNames: [...new Set(byId.values())],
      groupLinks: groups.map((g) => ({
        source,
        batch,
        id: String(g.id),
        title: g.title,
      })),
    },
  };
}

export function groupWriter(
  data: Library,
  rows: Row[],
  allocate: (preferred?: unknown) => number,
  iso: string,
) {
  const origin = data.books[data.index].archive;
  const links = data.groupLinks ?? [];
  const scoped = links.filter(
    (l) => origin && l.source === origin.source && l.batch === origin.batch,
  );
  const byId = new Map(rows.map((g) => [String(g.id), g]));
  for (const link of scoped) {
    if (!link.id) continue;
    const row = byId.get(link.id);
    if (!row || row.deletedAt) throw Error("原包分组不匹配");
    if (!link.title) Object.assign(row, { deletedAt: iso, updateTime: iso });
    else if (row.title !== link.title)
      Object.assign(row, { title: link.title, updateTime: iso });
  }
  const pending = origin
    ? scoped.filter((l) => !l.id).map((l) => l.title)
    : localGroupNames(data);
  const byTitle = new Map<string, Row>();
  let order = 0;
  for (const g of rows)
    if (!g.deletedAt) {
      order = Math.max(order, Number(g.sortNo) || 0);
      if (!byTitle.has(g.title)) byTitle.set(g.title, g);
    }
  function ensure(title: string, legacy?: Row) {
    let row = byTitle.get(title);
    if (!row) {
      row = {
        createTime: iso,
        updateTime: iso,
        ...legacy,
        id: allocate(legacy?.id),
        title,
        sortNo: ++order,
      };
      rows.push(row);
      byTitle.set(title, row);
    }
    return String(row.id);
  }
  // Preserve legacy SQLite metadata even when an empty group precedes it.
  const legacyRows = new Map<string, Row>();
  if (!origin)
    for (const book of data.books) {
      if (book.archive) continue;
      for (const raw of (book as typeof book & { legacy?: Row }).legacy
        ?.groups ?? []) {
        const g = JSON.parse(raw.payload);
        if (!g.deletedAt && (book.originalGroup === g.title || !legacyRows.has(g.title)))
          legacyRows.set(g.title, g);
      }
    }
  for (const title of pending) ensure(title, legacyRows.get(title));
  return (record: Row, book: Library["books"][number]) => {
    if (origin && book.groupOverride == null) return;
    const title = book.groupOverride ?? book.originalGroup;
    if (!title) {
      if (record.groupId != null || book.groupOverride != null)
        record.groupId = null;
      return;
    }
    if (
      origin &&
      byId.get(String(record.groupId))?.title === title &&
      !byId.get(String(record.groupId))?.deletedAt
    )
      return;
    record.groupId = ensure(title, legacyRows.get(title));
  };
}
