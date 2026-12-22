import type { Card } from "../core/cards.ts";
import type { MaterialData } from "../core/materialContract.ts";
import type { Library } from "../core/library.ts";
import { storyKey } from "../core/stories.ts";
type Row = Record<string, any>;
const compareRows = (a: Row, b: Row) =>
  (a.sortNo ?? 0) - (b.sortNo ?? 0) || a.id - b.id;
function preserveOrder(rows: Row[]) {
  if (
    !rows
      .slice()
      .sort(compareRows)
      .some((row, i) => row !== rows[i])
  )
    return false;
  rows.forEach((row, i) => (row.sortNo = i + 1));
  return true;
}
type Book = Library["books"][number];
type Owner = { materials?: MaterialData };
type Targets = {
  data?: MaterialData;
  chapters: Map<string, string>;
  cards: Card[];
};

export function materialTargets(
  book: Book,
  chapters: (number | string)[],
): Targets {
  const byKey = new Map<string, string>();
  book.chapters.forEach((c, i) => {
    const key = storyKey(c);
    if (!key) return;
    if (byKey.has(key)) throw Error("关联章节编号重复");
    byKey.set(key, String(chapters[i]));
  });
  return { data: book.materials, chapters: byKey, cards: book.cards };
}
export type MaterialTargets = ReturnType<typeof materialTargets>;

// Only text explicitly entered through the plain-text candidate editor is
// converted. Preserve arbitrary rich markup belonging to an imported record.
function html(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map(
      (s) =>
        "<p>" +
        (s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") ||
          "<br>") +
        "</p>",
    )
    .join("");
}
function plain(row: Row, key: string) {
  const value = row[key] ?? "";
  if (typeof value !== "string") throw Error("资料正文格式无效");
  if (row.inkboatPlainHtml === true) {
    const text = value
      .slice(3, -4)
      .split("</p><p>")
      .map((s) =>
        s === "<br>"
          ? ""
          : s
              .replace(/&lt;/g, "<")
              .replace(/&gt;/g, ">")
              .replace(/&amp;/g, "&"),
      )
      .join("\n");
    if (html(text) === value) return { content: text, plainHtml: true };
  }
  return { content: value };
}
function assignText(row: Row, k: string, text: string, convert?: boolean) {
  if (convert) {
    row[k] = html(text);
    row.inkboatPlainHtml = true;
  } else if (text || row[k] != null) {
    row[k] = text;
    delete row.inkboatPlainHtml;
  }
}

export function readMaterials(
  doc: Row,
  owner: string,
  cards: Card[],
  target?: Owner,
) {
  const folders: NonNullable<MaterialData["folders"]> = [],
    groups: NonNullable<MaterialData["groups"]> = [];
  for (const entity of ["character", "world_setting"] as const) {
    for (const g of (
      doc[entity === "character" ? "characterGroups" : "worldSettingGroups"] ??
      []
    )
      .slice()
      .sort(compareRows))
      if (g.deletedAt == null)
        groups.push({ entity, id: g.id, title: g.title });
  }
  const nodes = new Map<number, Row>();
  for (const r of (doc.outlineNodes ?? []).slice().sort(compareRows)) {
    if (![0, 1].includes(r.nodeType) || r.deletedAt != null) continue;
    if (
      !Number.isSafeInteger(r.id) ||
      nodes.has(r.id) ||
      String(r.bookId) !== owner ||
      typeof r.title !== "string"
    )
      throw Error("大纲归属或编号异常");
    nodes.set(r.id, r);
    const parentId = r.parentId == null ? "0" : String(r.parentId);
    const { content, plainHtml } = plain(r, "content");
    if (r.nodeType === 0)
      folders.push({ id: r.id, title: r.title, parentId, content });
    else
      cards.push({
        kind: "大纲",
        title: r.title,
        content,
        material: { parentId, plainHtml },
        removed: r.inkboatRemoved === true,
        referenceId: r.id,
      });
  }
  const valid = new Set<number>();
  for (const node of nodes.values()) {
    const path = new Set<number>();
    let row = node;
    while (
      row.parentId != null &&
      String(row.parentId) !== "0" &&
      !valid.has(row.id)
    ) {
      if (path.has(row.id)) throw Error("大纲目录形成循环");
      path.add(row.id);
      const parent = nodes.get(Number(row.parentId));
      if (
        !parent ||
        parent.nodeType !== 0 ||
        String(parent.id) !== String(row.parentId)
      )
        throw Error("上级大纲不存在或不属于本书");
      row = parent;
    }
    for (const id of path) valid.add(id);
  }
  if (target && (folders.length || groups.length)) {
    const data = (target.materials ??= {});
    if (folders.length) data.folders = folders;
    if (groups.length) data.groups = groups;
  }
  const events = new Map<number, Row>(
    (doc.timelineEvents ?? []).map((r: Row) => [r.id, r]),
  );
  const settings = new Map<number, Row>(
    (doc.worldSettings ?? []).map((r: Row) => [r.id, r]),
  );
  const characters = new Map<number, Row>(
    (doc.characters ?? []).map((r: Row) => [r.id, r]),
  );
  for (const card of cards) {
    const profile =
      card.kind === "角色"
        ? characters.get(card.referenceId!)
        : card.kind === "设定"
          ? settings.get(card.referenceId!)
          : undefined;
    if (profile?.groupId != null)
      (card.material ??= {}).groupId = String(profile.groupId);
    if (profile?.deletedAt != null) card.removed = true;
    if (card.kind === "时间线") {
      const e = events.get(card.referenceId!)!;
      if (e.deletedAt != null) card.removed = true;
      const meta = (card.material ??= {});
      for (const key of ["timeOrder", "lineType", "conflictLevel"] as const)
        if (e[key] != null) Object.assign(meta, { [key]: e[key] });
      if (e.chapterId !== undefined)
        meta.chapterId = e.chapterId == null ? null : String(e.chapterId);
      for (const key of ["characterIds", "settingIds"] as const)
        if (e[key] != null) meta[key] = e[key].map(String);
      for (const [links, table] of [
        [meta.characterIds, characters],
        [meta.settingIds, settings],
      ] as const) {
        for (const id of links ?? []) {
          const row = table.get(Number(id));
          if (!row || String(row.id) !== id || String(row.bookId) !== owner)
            throw Error("时间线关联的角色或设定不属于本书");
        }
      }
    }
    if (card.kind === "设定") {
      const row = settings.get(card.referenceId!)!;
      const { content, plainHtml } = plain(row, "detail");
      card.content = content;
      if (plainHtml) (card.material ??= {}).plainHtml = true;
      if (row.relatedChapterIds != null)
        (card.material ??= {}).relatedChapterIds =
          row.relatedChapterIds.map(String);
    }
  }
}
// Different native groups may have identical titles. Keep group identities
// when flattening an archive into a single-book transfer and back.
export function projectGroups(
  doc: Row,
  owner: string,
  cards: Card[],
  original: boolean,
  allocate: () => number,
  targets?: Targets,
) {
  const map = new Map<string, Row>();
  const ordered: Record<string, Row[]> = {
    characterGroups: [],
    worldSettingGroups: [],
  };
  // A single-book projection starts a fresh ID space. Never let an ID just
  // allocated for one group masquerade as the old ID of the next group.
  const source: Record<string, Row[]> = {
    characterGroups: doc.characterGroups?.slice() ?? [],
    worldSettingGroups: doc.worldSettingGroups?.slice() ?? [],
  };
  let changed = false;
  for (const g of targets?.data?.groups ?? []) {
    const table =
      g.entity === "character" ? "characterGroups" : "worldSettingGroups";
    const list: Row[] = (doc[table] ??= []);
    let row = original
      ? source[table].find((r) => r.id === g.id && r.deletedAt == null)
      : undefined;
    if (row && String(row.bookId) !== owner) throw Error("资料分组归属异常");
    if (!row) {
      row = {
        bookId: owner,
        id: allocate(),
        title: g.title,
        sortNo: list.length + 1,
      };
      list.push(row);
      changed = true;
    } else if (row.title !== g.title) {
      row.title = g.title;
      changed = true;
    }
    ordered[table].push(row);
    map.set((g.entity === "character" ? "角色" : "设定") + "/" + g.id, row);
  }
  // Absence means a legacy import did not map groups. An explicitly empty
  // list, on the other hand, represents deletion of the last group.
  if (targets?.data?.groups)
    for (const [table, rows] of Object.entries(ordered)) {
      if (preserveOrder(rows)) changed = true;
      if (!original || !doc[table]) continue;
      const keep = new Set(rows);
      const lost = new Set<string>();
      doc[table] = doc[table].filter((r: Row) => {
        if (String(r.bookId) !== owner || r.deletedAt != null || keep.has(r))
          return true;
        lost.add(String(r.id));
        return false;
      });
      if (lost.size) {
        changed = true;
        const items =
          table === "characterGroups" ? "characters" : "worldSettings";
        for (const row of doc[items] ?? [])
          if (
            String(row.bookId) === owner &&
            row.groupId != null &&
            lost.has(String(row.groupId))
          )
            row.groupId = null;
      }
    }
  const projected = cards.map((c) => {
    const group = map.get(c.kind + "/" + c.material?.groupId);
    if (!group || group.title !== (c.character?.group ?? c.world?.group))
      return c;
    return { ...c, material: { ...c.material, groupId: String(group.id) } };
  });
  return { cards: projected, changed };
}
export function saveMaterials(
  doc: Row,
  owner: string,
  cards: Card[],
  original: boolean,
  allocate: () => number,
  targets?: Targets,
) {
  const before = JSON.stringify([
    doc.outlineNodes,
    doc.worldSettings,
    doc.timelineEvents,
    doc.characterGroups,
    doc.worldSettingGroups,
  ]);
  const old: Row[] = doc.outlineNodes ?? [],
    outlines = cards.filter((c) => c.kind === "大纲");
  const source = old.slice();
  const folderMap = new Map<string, string>();
  const parents: { row: Row; id?: string | null }[] = [];
  const folders = targets?.data?.folders ?? [];
  for (const folder of folders) {
    let row =
      original &&
      source.find(
        (r) => r.id === folder.id && r.nodeType === 0 && r.deletedAt == null,
      );
    if (!row) {
      row = {
        id: allocate(),
        nodeType: 0,
        bookId: owner,
        sortNo: old.length + 1,
      };
      old.push(row);
    }
    row.title = folder.title;
    if (folder.content !== plain(row, "content").content)
      assignText(row, "content", folder.content, true);
    folderMap.set(String(folder.id), String(row.id));
    parents.push({ row, id: folder.parentId });
  }
  for (const c of outlines) {
    let row =
      original && c.referenceId !== undefined
        ? source.find((r) => r.nodeType === 1 && r.id === c.referenceId)
        : undefined;
    if (!row) {
      if (original && c.referenceId != null) throw Error("无法定位原始大纲");
      row = {
        bookId: owner,
        id: allocate(),
        nodeType: 1,
        sortNo: old.length + 1,
        parentId: "0",
      };
      old.push(row);
    }
    row.title = c.title;
    assignText(row, "content", c.content, c.material?.plainHtml);
    if (c.removed) row.inkboatRemoved = true;
    else delete row.inkboatRemoved;
    parents.push({ row, id: c.material?.parentId });
  }
  for (const { row, id } of parents)
    if (id !== undefined) {
      if (id == null || id === "0") {
        if (
          (row.parentId != null && String(row.parentId) !== "0") ||
          row.parentId === undefined
        )
          row.parentId = "0";
        continue;
      }
      const parent =
        folderMap.get(id) ??
        (original && old.some((r) => r.nodeType === 0 && String(r.id) === id)
          ? id
          : null);
      if (!parent) throw Error("大纲目录已缺失，无法导出");
      if (String(row.parentId) !== parent) row.parentId = parent;
    }
  const byParent = new Map<string, Row[]>();
  for (const { row } of parents) {
    const key = row.nodeType + "/" + (row.parentId ?? "0");
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(row);
  }
  for (const rows of byParent.values()) preserveOrder(rows);
  if (old.length) {
    const keep = new Set(folderMap.values());
    doc.outlineNodes =
      original && targets?.data?.folders
        ? old.filter(
            (r) =>
              r.nodeType !== 0 ||
              r.deletedAt != null ||
              String(r.bookId) !== owner ||
              keep.has(String(r.id)),
          )
        : old;
  }
  if (targets) {
    const directory = (kind: Card["kind"], table: string, order: string) => {
      const local = targets.cards.filter((c) => c.kind === kind),
        byKey = new Map<string, string>();
      const rows: Row[] = (doc[table] ?? [])
        .filter((r: Row) => String(r.bookId) === owner)
        .sort(
          (a: Row, b: Row) => (a[order] ?? 0) - (b[order] ?? 0) || a.id - b.id,
        );
      local.forEach((c, i) => {
        const key = storyKey(c);
        if (!key) return;
        if (byKey.has(key) || !rows[i]) throw Error("关联资料编号异常");
        byKey.set(key, String(rows[i].id));
      });
      return { rows, local, byKey };
    };
    const characters = directory("角色", "characters", "sortNo"),
      settings = directory("设定", "worldSettings", "sortNo"),
      events = directory("时间线", "timelineEvents", "timeOrder");
    const map = (ids: Map<string, string>, id: string, prior: unknown) => {
      const found = ids.get(id);
      if (!found) throw Error("关联资料或章节缺失，无法导出");
      return String(prior) === found ? prior : found;
    };
    settings.local.forEach((c, i) => {
      const row = settings.rows[i];
      if (c.material?.plainHtml) assignText(row, "detail", c.content, true);
      else if (c.material?.plainHtml === false) delete row.inkboatPlainHtml;
      if (c.material?.relatedChapterIds)
        row.relatedChapterIds = c.material.relatedChapterIds.map((id, j) =>
          map(targets.chapters, id, row.relatedChapterIds?.[j]),
        );
    });
    events.local.forEach((c, i) => {
      const m = c.material;
      if (!m) return;
      const row = events.rows[i];
      if (m.chapterId !== undefined)
        row.chapterId =
          m.chapterId === null
            ? null
            : map(targets.chapters, m.chapterId, row.chapterId);
      if (m.characterIds)
        row.characterIds = m.characterIds.map((id, j) =>
          map(characters.byKey, id, row.characterIds?.[j]),
        );
      if (m.settingIds)
        row.settingIds = m.settingIds.map((id, j) =>
          map(settings.byKey, id, row.settingIds?.[j]),
        );
    });
  }
  return (
    before !==
    JSON.stringify([
      doc.outlineNodes,
      doc.worldSettings,
      doc.timelineEvents,
      doc.characterGroups,
      doc.worldSettingGroups,
    ])
  );
}
