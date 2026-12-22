import type { Card } from "./cards.ts";
import { volumeOrder } from "./library.ts";
import { emptyStories, storyKey } from "./stories.ts";
import { sectionAt, renameSection } from "./sections.ts";
import { setVolumeSummary } from "./materialVolumes.ts";
import {
  specs,
  type MaterialDraft,
  type MaterialFields,
} from "./materialContract.ts";
import {
  cardKinds,
  graphTable,
  lookup,
  type Entry,
  type Owner,
} from "./materialIndex.ts";

function reserve(rows: Entry[], owner: Owner) {
  const used = new Set(rows.map((r) => r.id));
  for (const card of owner.cards)
    for (const key of [card.materialId, card.referenceId, storyKey(card)])
      if (key != null) used.add(String(key));
  let n = -Date.now();
  while (used.has(String(n))) n--;
  return n;
}
function nodeNumber(owner: Owner, c: Card) {
  if (c.node) return c.node;
  const taken = new Set(owner.cards.map((v) => v.node));
  let id = 1;
  while (taken.has(id)) id++;
  c.node = id;
  return id;
}
function keyFor(owner: Owner, row: Entry) {
  const target = row.chapter ?? row.card!;
  const key = storyKey(target);
  if (key) return key;
  const used = new Set(
    [
      ...owner.cards,
      ...owner.chapters,
      ...(owner.sectionTrash ?? []).flatMap((v) =>
        v.rows.map((r) => r.chapter),
      ),
    ].map(storyKey),
  );
  const root = (row.chapter ? "chapter-" : "card-") + row.id;
  let next = root;
  while (used.has(next)) next += "-";
  target.storyKey = next;
  return next;
}
function aliasList(name: string, aliases: string[]) {
  return [
    ...new Set(
      aliases.map((s) => s.trim()).filter((s) => s && s !== name.trim()),
    ),
  ];
}
// Convert public directory IDs into the durable, book-local keys used by the
// graph and both archive formats. Call only after all dependencies validate.
export function writeMaterial(
  owner: Owner,
  rows: Entry[],
  draft: MaterialDraft,
  item: MaterialFields,
  old?: Entry,
) {
  const { entity, fields } = draft;
  const id = old ? Number(old.id) : reserve(rows, owner);
  const patch = old ? fields : item;
  const changed = (key: string) => Object.hasOwn(patch, key);
  const ref = (collection: string, value: unknown) =>
    lookup(rows, collection, value)!;
  const native = (key: string) => {
    const f = specs[entity].fields[key];
    const value = item[key];
    if (
      !f.reference ||
      !["characters", "worldSettings", "chapters", "timelineEvents"].includes(
        f.reference,
      ) ||
      value == null ||
      value === ""
    )
      return value;
    const one = (id: string | number) => keyFor(owner, ref(f.reference!, id));
    return Array.isArray(value) ? value.map(one) : one(value);
  };
  if (entity === "volume") {
    const title = String(item.title);
    if (old) {
      const reason = renameSection(
        owner,
        sectionAt(owner, "volume", id - 1)!,
        title,
      );
      if (reason) throw Error(reason);
    } else owner.volumeNames = [...volumeOrder(owner), title];
    if (changed("summary"))
      setVolumeSummary(owner, title, String(item.summary));
    return String(volumeOrder(owner).indexOf(title) + 1);
  }
  if (entity === "outline" && item.nodeType === 0) {
    const value = {
      id,
      title: String(item.title),
      parentId: item.parentId as string | null,
      content: String(item.content),
    };
    if (old) Object.assign(old.row!, value);
    else ((owner.materials ??= {}).folders ??= []).push(value);
    return String(id);
  }
  if (entity === "character_relation") {
    const from = ref("characters", item.fromId).card!,
      to = ref("characters", item.toId).card!;
    if (old?.edge && old.card)
      old.card.links = old.card.links?.filter((x) => x !== old.edge);
    nodeNumber(owner, from);
    (from.links ??= []).push({
      to: nodeNumber(owner, to),
      label: String(item.label),
      materialId: id,
      relationType: String(item.relationType),
    });
    return String(id);
  }
  const kind = cardKinds[entity];
  if (kind) {
    const c: Card = old?.card ?? {
      kind,
      title: "",
      content: "",
      removed: false,
    };
    c.materialId = id;
    c.title = String(item.name ?? item.title);
    if (changed("groupId"))
      (c.material ??= {}).groupId = item.groupId as string | null;
    if (entity === "character") {
      const { name, groupId, ...profile } = patch;
      c.character = { ...c.character, ...profile };
      if (changed("groupId"))
        c.character.group =
          groupId == null
            ? ""
            : String(ref("characterGroups", groupId).fields.title);
      if (changed("aliases") || (changed("name") && c.character.aliases))
        c.character.aliases = aliasList(c.title, item.aliases as string[]);
    } else if (entity === "world_setting") {
      c.world = { ...c.world, type: Number(item.type) };
      if (changed("groupId"))
        c.world.group =
          item.groupId == null
            ? ""
            : String(ref("worldSettingGroups", item.groupId).fields.title);
      if (changed("detail")) {
        c.content = String(item.detail);
        (c.material ??= {}).plainHtml = true;
      }
      if (changed("relatedChapterIds"))
        (c.material ??= {}).relatedChapterIds = native(
          "relatedChapterIds",
        ) as string[];
    } else if (entity === "outline") {
      (c.material ??= {}).parentId = item.parentId as string | null;
      if (changed("content")) {
        c.content = String(item.content);
        c.material.plainHtml = true;
      }
    } else {
      c.content = String(item.summary);
      c.event = { ...c.event };
      for (const key of [
        "timeLabel",
        "timePoint",
        "location",
        "cause",
        "effect",
        "note",
      ] as const)
        if (changed(key)) c.event[key] = String(item[key]);
      const meta = (c.material ??= {});
      if (changed("chapterId"))
        meta.chapterId = native("chapterId") as string | null;
      if (changed("characterIds"))
        meta.characterIds = native("characterIds") as string[];
      if (changed("settingIds"))
        meta.settingIds = native("settingIds") as string[];
      if (changed("lineType")) meta.lineType = String(item.lineType);
      if (changed("conflictLevel"))
        meta.conflictLevel = Number(item.conflictLevel);
      if (changed("timeOrder")) meta.timeOrder = Number(item.timeOrder);
      if (!old && !Object.hasOwn(fields, "timeOrder"))
        meta.timeOrder =
          rows.reduce(
            (n, r) =>
              r.entity === "timeline_event"
                ? Math.max(n, Number(r.fields.timeOrder))
                : n,
            0,
          ) + 10;
      if (changed("relatedEventIds")) {
        nodeNumber(owner, c);
        c.links = (item.relatedEventIds as string[]).map((key) => {
          const to = nodeNumber(owner, ref("timelineEvents", key).card!);
          return (
            c.links?.find((link) => link.to === to) ?? { to, label: "关联" }
          );
        });
      }
      if (changed("storylineId") && (item.storylineId || owner.stories)) {
        const stories = (owner.stories ??= emptyStories());
        const key = keyFor(owner, {
          id: String(id),
          collection: "timelineEvents",
          fields: item,
          card: c,
        });
        stories.timelineLinks = stories.timelineLinks.filter(
          (v) => String(v.eventId) !== key,
        );
        if (item.storylineId)
          stories.timelineLinks.push({
            eventId: key,
            storylineId: String(item.storylineId),
          });
      }
    }
    if (!old) owner.cards.push(c);
    if (entity === "timeline_event" && changed("timeOrder")) {
      // The ZIP writer projects event IDs in directory order, so keep its
      // event rows in step with explicit author-approved timeOrder changes.
      const ordered = owner.cards
        .filter((r) => r.kind === "时间线")
        .sort(
          (a, b) => (a.material?.timeOrder ?? 0) - (b.material?.timeOrder ?? 0),
        );
      let next = 0;
      owner.cards.forEach((row, i) => {
        if (row.kind === "时间线") owner.cards[i] = ordered[next++];
      });
    }
    return String(id);
  }
  const stories = (owner.stories ??= emptyStories());
  const table = stories[graphTable(entity)] as Record<string, unknown>[];
  const time = new Date().toISOString();
  const updated: Record<string, unknown> = { updateTime: time };
  for (const key of Object.keys(patch)) updated[key] = native(key);
  if (entity === "storyline_node" && updated.storylineId === null)
    updated.storylineId = "";
  if (old) Object.assign(old.row!, { id }, updated);
  else {
    const i = table.length;
    const row = {
      id,
      ...updated,
      sortNo:
        table.reduce((n, r) => Math.max(n, Number(r.sortNo ?? 0)), 0) + 10,
    };
    if (["storyline", "storyline_node", "plot_binding"].includes(entity))
      Object.assign(row, { createTime: time, userId: "guest", payload: null });
    if (entity === "storyline")
      Object.assign(row, { hookCount: 0, pendingHookCount: 0 });
    if (entity === "storyline_node")
      Object.assign(row, {
        predecessorNodeIds: [],
        successorNodeIds: [],
        positionX: i === 0 ? 300 : 160 + (i % 3) * 260,
        positionY: i === 0 ? 80 : 230 + Math.floor(i / 3) * 170,
      });
    if (entity === "plot_binding")
      Object.assign(row, {
        anchorStart: null,
        anchorEnd: null,
        anchorText: "",
      });
    table.push(row);
  }
  return String(id);
}
