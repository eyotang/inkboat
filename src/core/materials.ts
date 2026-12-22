import type { Card } from "./cards.ts";
import { checkSection, sectionAt } from "./sections.ts";
import { materialVolumes } from "./materialVolumes.ts";
import {
  indexMaterials,
  lookup,
  materialReferences,
  identifier,
  snapshot,
  initialFields,
  type Entry,
  type Owner,
} from "./materialIndex.ts";
import { storyKey } from "./stories.ts";
import {
  parseMaterial,
  specs,
  validMaterial,
  type MaterialDraft,
} from "./materialContract.ts";
import { writeMaterial } from "./materialApply.ts";
export { materialVolumes, materialReferences };
type Step = {
  call: { name: string; args: Record<string, unknown> };
  result: string;
};
type Request = ReturnType<typeof parseMaterial>;

function approved(owner: Owner, cards: Card[], steps: Step[]) {
  const seen = new Set<string>();
  for (const {
    call: { name, args },
    result,
  } of steps) {
    const directory =
      name === "list_chapters" ||
      (name === "read_book" && args.view === "chapters");
    const references =
      name === "read_references" ||
      (name === "read_book" && args.view === "references");
    if (!directory && !references) continue;
    const view = JSON.parse(result);
    if (references) {
      const { view: ignored, ...filter } = args;
      const expected = JSON.parse(materialReferences(owner, cards, filter));
      if (
        Object.keys(expected).some(
          (k) => JSON.stringify(expected[k]) !== JSON.stringify(view[k]),
        )
      )
        throw Error("资料发生变化，请重新读取");
      for (const [collection, items] of Object.entries(expected))
        if (Array.isArray(items) && collection !== "资料")
          for (const row of items) seen.add(collection + "/" + row.id);
    } else {
      const volumes = materialVolumes(owner);
      if (JSON.stringify(view.分卷) !== JSON.stringify(volumes))
        throw Error("读取的目录不属于本书或已变化，请重新读取");
      for (const v of volumes) seen.add("local_volumes/" + v.volumeId);
      for (const item of view.目录 ?? []) {
        const ch = owner.chapters[Number(item.chapterId) - 1];
        if (
          ch &&
          volumes[Number(item.volumeId) - 1]?.标题 === ch.volume &&
          (item.标题 === ch.title ||
            (item.标题.endsWith("…") &&
              ch.title.startsWith(item.标题.slice(0, -1))))
        )
          seen.add("chapters/" + item.chapterId);
      }
    }
  }
  return seen;
}
const pairs = [
  ["fromId", "toId"],
  ["fromStorylineId", "toStorylineId"],
  ["fromNodeId", "toNodeId"],
];
function check(
  owner: Owner,
  rows: Entry[],
  input: Request,
  requireRead: (row: Entry) => void,
) {
  const { entity, targetId, fields } = input,
    spec = specs[entity];
  const old = targetId ? lookup(rows, spec.collection, targetId) : undefined;
  if (targetId && !old) throw Error("原资料不存在或未经核对，请重新读取");
  if (old) requireRead(old);
  const item = { ...(old?.fields ?? initialFields(entity)), ...fields };
  for (const [key, f] of Object.entries(spec.fields)) {
    if (!f.reference) continue;
    const value = item[key];
    for (const ref of Array.isArray(value) ? value : [value]) {
      if (ref == null || ref === "" || (key === "parentId" && ref === "0"))
        continue;
      const target = lookup(rows, f.reference, ref);
      if (!target || (key === "parentId" && target.fields.nodeType !== 0))
        throw Error(f.label + "不存在或不属于本书");
      if (Object.hasOwn(fields, key)) requireRead(target);
      if (key === "relatedEventIds" && target === old)
        throw Error("时间线事件不能关联自身");
    }
  }
  if (entity === "volume") {
    if (old) {
      const at = sectionAt(owner, "volume", Number(targetId) - 1);
      const why = at && checkSection(owner, at, String(item.title));
      if (!at || why) throw Error(why || "分卷已变化");
      if (
        (owner.volumeNames ?? []).filter((v) => v === old.fields.title).length >
        1
      )
        throw Error("同名分卷无法确定目标，请先区分卷名");
    } else if (
      rows.some((r) => r.entity === "volume" && r.fields.title === item.title)
    )
      throw Error("已有同名分卷");
  }
  if (entity === "outline") {
    if (old && item.nodeType !== old.fields.nodeType)
      throw Error("不能改变已有大纲的节点类型");
    const seen = new Set([targetId]);
    let parent = item.parentId;
    while (parent && parent !== "0") {
      const directory = lookup(rows, spec.collection, parent);
      if (
        !directory ||
        directory.fields.nodeType !== 0 ||
        seen.has(directory.id)
      )
        throw Error("上级大纲无效或形成循环");
      seen.add(directory.id);
      parent = directory.fields.parentId;
    }
  }
  for (const [a, b] of pairs) {
    if (!Object.hasOwn(item, a)) continue;
    if (String(item[a]) === String(item[b])) throw Error("关系不能指向自身");
    if (
      rows.some(
        (r) =>
          r !== old &&
          r.entity === entity &&
          ((String(r.fields[a]) === String(item[a]) &&
            String(r.fields[b]) === String(item[b])) ||
            (a === "fromId" &&
              String(r.fields[a]) === String(item[b]) &&
              String(r.fields[b]) === String(item[a]))),
      )
    )
      throw Error("关系已存在，请读取后修改");
  }
  if (
    entity === "plot_binding" &&
    !item.storylineNodeId &&
    !item.timelineEventId
  )
    throw Error("章节引用需要剧情节点或时间线事件");
  const title = String(
    item.name ||
      item.title ||
      item.label ||
      item.anchorLabel ||
      item.description ||
      spec.label,
  );
  return { old, item, title };
}
export function prepareMaterial(
  owner: Owner,
  cards: Card[],
  args: unknown,
  steps: Step[],
): MaterialDraft {
  const input = parseMaterial(args),
    rows = indexMaterials(owner, cards),
    seen = approved(owner, cards, steps);
  const basis = new Map<string, MaterialDraft["basis"][number]>();
  const { title } = check(owner, rows, input, (row) => {
    const key = identifier(row);
    if (!seen.has(key))
      throw Error(
        row.entity === "volume" || row.chapter
          ? "请先读取本书目录"
          : "请先读取当前作品资料并核对编号",
      );
    basis.set(key, {
      collection: row.collection,
      id: row.id,
      version: snapshot(row),
    });
  });
  return {
    ...input,
    title,
    bookId: owner.localBookId,
    basis: [...basis.values()],
  };
}
// Do not mutate on a read. Once the proposal is being saved, pin identifiers
// inside that same edit so even identical local cards survive reordering.
export function pinMaterial(owner: Owner, cards: Card[], draft: MaterialDraft) {
  if (!draft.basis.length) return;
  const { rows } = reviewMaterial(owner, cards, draft);
  const linked = draft.basis.map((b) => lookup(rows, b.collection, b.id)!);
  const kinds = new Set(linked.map((r) => r.card?.kind));
  for (const { card, edge, id } of rows)
    if (card && !edge && kinds.has(card.kind)) card.materialId ??= Number(id);
  for (const row of linked) {
    if (row.chapter && !storyKey(row.chapter))
      row.chapter.storyKey = crypto.randomUUID();
    if (row.edge) row.edge.materialId ??= Number(row.id);
  }
  const pinned = indexMaterials(owner, cards);
  for (const b of draft.basis)
    b.version = snapshot(lookup(pinned, b.collection, b.id)!);
}
export function prepareOutline(
  owner: Owner,
  cards: Card[],
  args: Record<string, unknown>,
  steps: Step[],
): MaterialDraft {
  if (
    typeof args.outlineId !== "string" ||
    !args.outlineId ||
    typeof args.content !== "string" ||
    !args.content.trim() ||
    typeof args.title !== "string" ||
    !args.title.trim()
  )
    throw Error("大纲草稿内容无效");
  const input = {
    entity: "outline",
    targetId: args.outlineId,
    fields: { title: args.title, content: args.content.trim() },
  };
  const draft = prepareMaterial(owner, cards, input, steps);
  if (
    lookup(indexMaterials(owner, cards), "outlineNodes", draft.targetId)?.fields
      .nodeType !== 1
  )
    throw Error("目录节点没有正文可改，请新建正文大纲");
  return { ...draft, origin: "outline" };
}
export function reviewMaterial(
  owner: Owner,
  cards: Card[],
  draft: MaterialDraft,
  fields: unknown = draft.fields,
) {
  if (
    !validMaterial(draft) ||
    owner.localBookId !== draft.bookId ||
    draft.declined ||
    draft.appliedEntityId
  )
    throw Error("候选不属于本书或已处理");
  const input = parseMaterial({
    entity: draft.entity,
    targetId: draft.targetId,
    fields,
  });
  const rows = indexMaterials(owner, cards);
  const { old, item, title } = check(owner, rows, input, (row) => {
    const prior = draft.basis.find(
      (b) => b.collection === row.collection && b.id === row.id,
    );
    if (!prior || prior.version !== snapshot(row))
      throw Error("目标或关联资料未读取或发生变化，请重新读取");
  });
  return { rows, old, item, next: { ...draft, ...input, title } };
}
export function applyMaterial(
  owner: Owner,
  cards: Card[],
  draft: MaterialDraft,
  fields?: unknown,
): MaterialDraft {
  const { rows, old, item, next } = reviewMaterial(owner, cards, draft, fields);
  const appliedEntityId = writeMaterial(owner, rows, next, item, old);
  return { ...next, appliedEntityId };
}
export function materialSummary(d: MaterialDraft) {
  const title = specs[d.entity].label + "「" + d.title + "」";
  return (
    (d.targetId ? "更新" : "创建") +
    title +
    (d.entity === "volume" && !d.targetId
      ? "，追加到作品目录末尾。"
      : "。只保存预览中列出的字段。")
  );
}
export function materialPreview(d: MaterialDraft) {
  return Object.entries(specs[d.entity].fields).flatMap(([key, f]) => {
    if (!Object.hasOwn(d.fields, key)) return [];
    const v = d.fields[key];
    const ix =
      typeof v === "number" || typeof v === "string"
        ? f.enum?.indexOf(v)
        : undefined;
    const value = Array.isArray(v)
      ? v.join("、")
      : ix !== undefined && ix >= 0
        ? f.options![ix]
        : String(v ?? "");
    return [{ key, label: f.label, value: value || "清空" }];
  });
}
export function materialText(d: MaterialDraft) {
  return [
    materialSummary(d),
    ...materialPreview(d).map((r) => r.label + " · " + r.value),
  ].join("\n");
}
