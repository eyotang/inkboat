import { readWorld, writeWorld } from "./world.ts";
import { readWords, writeWords } from "./wordLibrary.ts";
import { timelineCards, saveEvents } from "./timeline.ts";
import type { Card } from "../core/cards.ts";
import { readCharacters, saveCharacters } from "./characters.ts";
import { hasStories, importStories, saveStories, type StoryTargets } from "./stories.ts";
import type { Stories } from "../core/stories.ts";
import type { MaterialData } from "../core/materialContract.ts";
import {readMaterials,saveMaterials,projectGroups,type MaterialTargets} from "./materials.ts";
type Row = Record<string, any>;
function record(table: Row, bookId: string) {
  const matches = table.records.filter((r: Row) => String(r.key) === bookId);
  if (matches.length > 1) throw Error("参考资料重复");
  const value = matches[0]?.value;
  if (value?.version !== 1) {
    if (
      table.db === "ew-local-reference" &&
      (hasStories(value) || value?.timelineEvents?.length ||
        value?.characters?.length ||
        value?.worldSettings?.length || value?.commonWords?.length)
    )
      throw Error("参考资料版本不支持");
    return;
  }
  if (
    !["number", "string"].includes(typeof value.bookId) ||
    String(value.bookId) !== bookId ||
    (value.characters !== undefined && !Array.isArray(value.characters))
  )
    throw Error("角色归属异常");
  const groups = new Set<string>();
  for (const g of value.characterGroups ?? []) {
    if (
      !g ||
      !["number", "string"].includes(typeof g.bookId) ||
      String(g.bookId) !== bookId ||
      !Number.isSafeInteger(g.id) ||
      groups.has(String(g.id)) ||
      typeof g.title !== "string"
    )
      throw Error("角色分组归属异常");
    groups.add(String(g.id));
  }
  for (const c of value.characters ?? [])
    if (
      !["number", "string"].includes(typeof c.bookId) ||
      String(c.bookId) !== bookId ||
      (c.groupId != null &&
        (!["number", "string"].includes(typeof c.groupId) ||
          !groups.has(String(c.groupId))))
    )
      throw Error("角色分组不存在");
  return value;
}
export function readReferences(table: Row, bookId: string, target?:{stories?:Stories;materials?:MaterialData}): Card[] {
  const doc = record(table, bookId);
  if (!doc) return [];
  const graph=importStories(doc,bookId);
  if (graph && target) target.stories=graph;
  const result=referenceCards(doc,bookId);
  readMaterials(doc,bookId,result,target);
  result.push(...readWords(doc,bookId));
  return result;
}
function referenceCards(doc:Row,bookId:string):Card[] {
  const actors = readCharacters(doc, bookId);
  return [
    ...actors,
    ...timelineCards(doc, bookId, actors.length),
    ...readWorld(doc, bookId),
  ];
}
export function referenceWriter(table: Row) {
  const ids = new Set<number>();
  for (const { value } of table.records)
    for (const list of Object.values(value ?? {}))
      if (Array.isArray(list))
        for (const row of list) if (row?.id != null) ids.add(Number(row.id));
  let next = 1;
  return (bookId: string, cards: Card[], original: boolean, story?:StoryTargets,materials?:MaterialTargets) => {
    const actors = cards.filter((c) => c.kind === "角色");
    if (
      !story && !actors.length && !materials?.data?.folders && !materials?.data?.groups &&
      !cards.some((c) => c.kind === "时间线" || c.kind === "设定"||c.kind==="大纲"||c.kind==="词库")
    )
      return false;
    let doc = record(table, bookId);
    if (!doc) {
      if (table.records.some((r: Row) => String(r.key) === bookId))
        throw Error("无法安全更新旧参考资料");
      doc = {
        version: 1,
        bookId,
        characters: [],
        updatedAt: new Date().toISOString(),
      };
      table.records.push({ key: bookId, value: doc });
    }
    const allocate = () => {
      while (ids.has(next)) next++;
      ids.add(next);
      return next++;
    };
    let changed = saveEvents(doc, bookId, cards, original, allocate);
    const grouped=projectGroups(doc,bookId,cards,original,allocate,materials);
    if (grouped.changed) changed=true;
    if (writeWorld(doc, bookId, grouped.cards, original, allocate)) changed = true;
    if (
      actors.length &&
      saveCharacters(doc, bookId, grouped.cards.filter(c=>c.kind==="角色"), original, allocate)
    )
      changed = true;
    if(saveMaterials(doc,bookId,cards,original,allocate,materials))changed=true;
    if(writeWords(doc,bookId,cards,original,allocate))changed=true;
    if(story && saveStories(doc,bookId,referenceCards(doc,bookId),story,original,allocate))changed=true;
    if (changed) doc.updatedAt = new Date().toISOString();
    return changed;
  };
}
