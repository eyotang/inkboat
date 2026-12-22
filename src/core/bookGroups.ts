// An empty group has no book to carry its archive identity. Keep its original
// key independently so renaming and soft deletion survive a batch round trip.
export type GroupLink = {
  source: string;
  batch: string;
  id: string;
  title: string;
  local?: true;
};
export function validateGroupLinks(
  links: GroupLink[] | undefined,
  names: string[],
) {
  if (links === undefined) return;
  const invalid = () => {
    throw Error("分组来源异常");
  };
  if (!Array.isArray(links)) invalid();
  const keys = new Set<string>(),
    visible = new Set(names);
  for (const row of links) {
    if (
      !row ||
      (row.local !== undefined && row.local !== true) ||
      typeof row.source !== "string" ||
      !/^[a-f0-9]{64}$/.test(row.source) ||
      typeof row.batch !== "string" ||
      typeof row.id !== "string" ||
      (row.id && (!Number.isSafeInteger(Number(row.id)) || !Number(row.id))) ||
      typeof row.title !== "string" ||
      (row.title ? !visible.has(row.title) : !row.id)
    )
      invalid();
    const key = JSON.stringify([
      row.source,
      row.batch,
      row.id,
      row.id ? "" : row.title,
    ]);
    if (keys.has(key)) invalid();
    keys.add(key);
  }
}

// A local empty group can share its display name with an imported group.
// Keep both memberships even after the catalog collapses duplicate labels.
export function localGroupNames(directory: {
  groupNames: string[];
  groupLinks?: GroupLink[];
}) {
  const links = directory.groupLinks ?? [];
  const linked = new Set(links.map((l) => l.title));
  const local = new Set(links.filter((l) => l.local).map((l) => l.title));
  return directory.groupNames.filter(
    (title) => !linked.has(title) || local.has(title),
  );
}
