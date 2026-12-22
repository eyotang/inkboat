import type { Card } from "./cards.ts";
import type { Library } from "./library.ts";
import { worldTypes } from "./world.ts";
import { referenceText } from "./referenceTreeText.ts";

export type ReferenceKind = "大纲" | "设定";
export type ReferenceOwner = Library["books"][number];
export type ReferenceBranch = {
  id: string;
  title: string;
  parent: string;
  depth: number;
  items: Card[];
};
export const virtual = "root";
const legacy = (name: string) => "name:" + name;
export const rootTitle = (kind: ReferenceKind) =>
  kind === "大纲" ? "默认分类" : "未分组";
export const branchTitle = (kind: ReferenceKind) =>
  kind === "大纲" ? "文件夹" : "分组";

function reserve(owner: ReferenceOwner) {
  const used = new Set<number | undefined>();
  for (const c of owner.cards) {
    used.add(c.referenceId);
    used.add(c.materialId);
    used.add((c as Card & { singleBookRow?: number }).singleBookRow);
  }
  for (const row of [
    ...(owner.materials?.groups ?? []),
    ...(owner.materials?.folders ?? []),
  ])
    used.add(row.id);
  let n = -Date.now();
  while (used.has(n)) n--;
  return n;
}

// Preserve original group numbers even if two groups have the same name.
// Older cards have only the free-text group from the original flat editor.
export function referenceBranches(
  owner: ReferenceOwner,
  kind: ReferenceKind,
  all = false,
) {
  const outline = kind === "大纲";
  const byId = new Map<string, ReferenceBranch>();
  const add = (id: string, title: string, parent?: string | null) => {
    const row: ReferenceBranch = {
      id,
      title,
      parent: parent || "0",
      depth: 0,
      items: [],
    };
    byId.set(id, row);
    return row;
  };
  const names = new Map<string, ReferenceBranch | null>();
  if (outline)
    for (const f of owner.materials?.folders ?? [])
      add(String(f.id), f.title, f.parentId);
  else
    for (const g of owner.materials?.groups ?? [])
      if (g.entity === "world_setting") {
        const row = add(String(g.id), g.title);
        names.set(g.title, names.has(g.title) ? null : row);
      }
  const root = add(virtual, rootTitle(kind));
  for (const c of owner.cards) {
    if (c.kind !== kind || (!all && c.removed)) continue;
    let dest = root;
    if (outline) {
      const p = c.material?.parentId;
      if (p && p !== "0") dest = byId.get(p) ?? root;
    } else {
      const name = c.world?.group;
      const id = c.material?.groupId;
      const group = id ? byId.get(id) : undefined;
      if (group && name === group.title) dest = group;
      else if (name)
        dest =
          names.get(name) ?? byId.get(legacy(name)) ?? add(legacy(name), name);
    }
    dest.items.push(c);
  }
  byId.delete(virtual);
  if (!outline) return [...byId.values(), ...(root.items.length ? [root] : [])];
  const children = new Map<string, ReferenceBranch[]>();
  for (const f of byId.values()) {
    const key = f.parent === "0" || !byId.has(f.parent) ? "0" : f.parent;
    if (!children.has(key)) children.set(key, []);
    children.get(key)!.push(f);
  }
  const result: ReferenceBranch[] =
    root.items.length || !byId.size ? [root] : [];
  // Imported archives may contain nested groups. Don't recursively descend
  // through arbitrary user data, or hide malformed legacy orphan groups.
  const stack = (children.get("0") ?? []).slice().reverse();
  const seen = new Set<string>();
  while (stack.length) {
    const row = stack.pop()!;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    result.push(row);
    const list = children.get(row.id) ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].depth = row.depth + 1;
      stack.push(list[i]);
    }
  }
  for (const f of byId.values()) if (!seen.has(f.id)) result.push(f);
  return result;
}

export function visibleBranches(
  rows: ReferenceBranch[],
  query: string,
  collapsed: Set<string>,
) {
  const q = query.trim().toLowerCase();
  const shown: ReferenceBranch[] = [];
  if (!q) {
    let hideAt = Infinity;
    for (const row of rows) {
      if (row.depth > hideAt) continue;
      const shut = collapsed.has(row.id);
      hideAt = shut ? row.depth : Infinity;
      shown.push(shut ? { ...row, items: [] } : row);
    }
    return shown;
  }
  const match = (s: string) => s.toLowerCase().includes(q);
  const keep = new Set<string>();
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    const items = match(row.title)
      ? row.items
      : row.items.filter(
          (c) =>
            match(c.title) ||
            match(referenceText(c)) ||
            (c.world && match(worldTypes[c.world.type])),
        );
    if (items.length || match(row.title) || keep.has(row.id)) {
      shown.push({ ...row, items });
      keep.add(row.parent);
    }
  }
  return shown.reverse();
}

type GroupChange = (card: Card, mutate: () => void) => void;
const direct: GroupChange = (_card, fn) => fn();
function assignGroup(
  card: Card,
  id: string,
  title: string,
  change: GroupChange,
) {
  change(card, () => {
    (card.material ??= {}).groupId =
      id === virtual || id.startsWith("name:") ? null : id;
    card.world = { type: 5, ...card.world, group: id === virtual ? "" : title };
  });
}
function addBranch(
  owner: ReferenceOwner,
  kind: ReferenceKind,
  parent = "0",
  name = "新建" + branchTitle(kind),
) {
  const id = reserve(owner);
  const m = (owner.materials ??= {});
  if (kind === "大纲")
    (m.folders ??= []).push({ id, title: name, parentId: parent, content: "" });
  else (m.groups ??= []).push({ id, title: name, entity: "world_setting" });
  return String(id);
}

export function referenceActions(
  owner: ReferenceOwner,
  kind: ReferenceKind,
  change: GroupChange = direct,
) {
  const outline = kind === "大纲";
  const all = () => referenceBranches(owner, kind, true);
  const find = (id: string) => all().find((r) => r.id === id);
  const valid = (card: Card) =>
    owner.cards.includes(card) && card.kind === kind && !card.removed;
  function group(id: string) {
    if (id === virtual) return { id, title: rootTitle(kind) };
    return find(id);
  }
  function folder(parent = "0") {
    if (parent !== "0" && (!outline || parent === virtual || !find(parent)))
      return;
    return addBranch(owner, kind, parent);
  }
  function move(card: Card, id: string) {
    const next = group(id);
    if (!next || !valid(card)) return false;
    if (outline) (card.material ??= {}).parentId = id === virtual ? "0" : id;
    else assignGroup(card, id, next.title, change);
    return true;
  }
  function add(id?: string) {
    let target = id;
    if (!target) {
      const rows = referenceBranches(owner, kind);
      target =
        rows.find((r) => r.id !== virtual)?.id ?? rows[0]?.id ?? folder();
    }
    if (!target || !group(target)) return;
    const card: Card = {
      kind,
      title: "新" + kind,
      content: "",
      removed: false,
      material: { plainHtml: true },
      materialId: reserve(owner),
    };
    owner.cards.push(card);
    move(card, target);
    return card;
  }
  function rename(id: string, value: string) {
    const title = value.trim();
    const before = find(id);
    if (!before || id === virtual || !title) return;
    if (outline)
      owner.materials!.folders!.find((f) => String(f.id) === id)!.title = title;
    else {
      const row = owner.materials?.groups?.find(
        (g) => g.entity === "world_setting" && String(g.id) === id,
      );
      if (row) row.title = title;
      else id = addBranch(owner, kind, "0", title);
      for (const c of before.items) assignGroup(c, id, title, change);
    }
    return id;
  }
  function remove(id: string) {
    const rows = all();
    const index = rows.findIndex((r) => r.id === id);
    if (id === virtual || index === -1) return;
    const row = rows[index];
    if (!outline) {
      for (const c of row.items) assignGroup(c, virtual, "", change);
      if (owner.materials?.groups)
        owner.materials.groups = owner.materials.groups.filter(
          (g) => g.entity !== "world_setting" || String(g.id) !== id,
        );
    } else {
      const removed = new Set([id]);
      for (let i = index + 1; i < rows.length && rows[i].depth > row.depth; i++)
        removed.add(rows[i].id);
      owner.materials!.folders = owner.materials!.folders!.filter(
        (f) => !removed.has(String(f.id)),
      );
      // Keep child cards recoverable in the existing trash. Their deleted
      // parent is not a valid target for archive / single-book export.
      for (const c of owner.cards)
        if (c.kind === kind && removed.has(c.material?.parentId ?? "")) {
          c.removed = true;
          c.material!.parentId = "0";
        }
    }
  }
  function reorder(source: Card | string, dest: Card | string) {
    if (source === dest) return;
    if (typeof source === "string") {
      if (typeof dest !== "string" || source === virtual || dest === virtual)
        return;
      const a = find(source),
        b = find(dest);
      if (!a || !b || a.parent !== b.parent) return;
      // Materialize name-only groups once the author orders them.
      if (!outline)
        for (const row of [a, b])
          if (row.id.startsWith("name:")) row.id = rename(row.id, row.title)!;
      const rows = outline ? owner.materials?.folders : owner.materials?.groups;
      if (!rows) return;
      const indices = rows.flatMap((row, i) =>
        !("entity" in row) || row.entity === "world_setting" ? [i] : [],
      );
      const items = indices.map((i) => rows[i]);
      const i = items.findIndex((f) => String(f.id) === a.id),
        j = items.findIndex((f) => String(f.id) === b.id);
      if (i < 0 || j < 0) return;
      items.splice(j, 0, items.splice(i, 1)[0]);
      indices.forEach((at, n) => {
        rows[at] = items[n];
      });
      return;
    }
    if (!valid(source)) return;
    const target =
      typeof dest === "string"
        ? group(dest)
        : valid(dest)
          ? all().find((f) => f.items.includes(dest))
          : undefined;
    if (!target) return;
    const list =
      all()
        .find((f) => f.id === target.id)
        ?.items.filter((c) => !c.removed) ?? [];
    const index = typeof dest === "string" ? list.length : list.indexOf(dest);
    if (index < 0 || !move(source, target.id)) return;
    const picked = new Set([...list, source]);
    const sorted = list.filter((c) => c !== source);
    sorted.splice(index, 0, source);
    let n = 0;
    owner.cards.forEach((c, i) => {
      if (picked.has(c)) owner.cards[i] = sorted[n++];
    });
  }
  return { add, move, folder, rename, remove, reorder };
}
