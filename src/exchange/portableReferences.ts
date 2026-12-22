import type {MaterialTargets} from "./materials.ts";
import { validateCards, type Card } from "../core/cards.ts";
import type { TransferBook } from "../core/bookTransfer.ts";
import { storyKey } from "../core/stories.ts";
import { readReferences, referenceWriter } from "./references.ts";
import { linkPortableWords } from "./wordLibrary.ts";
import { storyChapters, type StoryTargets } from "./stories.ts";
type Row = Record<string, any>;
type PortableCard = Card & { singleBookRow?: number };

// Native single-book references omit the IndexedDB envelope. Verify ownership
// before projecting them as portable cards, never as trusted ZIP references.
export function referenceCards(
  reference: Row,
  owner: string,
  book?: TransferBook,
): PortableCard[] {
  if (
    !reference ||
    typeof reference !== "object" ||
    Array.isArray(reference) ||
    (reference.bookId != null && String(reference.bookId) !== owner)
  )
    throw Error();
  for (const list of Object.values(reference))
    if (
      Array.isArray(list) &&
      list.some((r) => r?.bookId != null && String(r.bookId) !== owner)
    )
      throw Error();
  const value = { ...reference, bookId: owner, version: 1 };
  const result: PortableCard[] = readReferences(
    { records: [{ key: owner, value }] },
    owner,
    book,
  ).map(({ referenceId, ...card }) => ({
    ...card,
    singleBookRow: referenceId,
  }));
  validateCards(result);
  if (book) {
    const chapters = new Set(book.chapters.map(storyKey));
    if(book.stories)storyChapters(book.stories, (id) => {
      if (!chapters.has(String(id))) throw Error("故事线关联章节不属于本书");
    });
    for(const c of result){
      for(const id of [c.material?.chapterId,...(c.material?.relatedChapterIds??[])])
        if(id!=null&&!chapters.has(id))throw Error("资料关联章节不属于本书");
    }
  }
  return result;
}

export function writeReferences(
  owner: string,
  cards: PortableCard[],
  original?: Row,
  story?: StoryTargets,
  materials?: MaterialTargets,
) {
  const doc: Row = {
    ...JSON.parse(JSON.stringify(original ?? {})),
    bookId: owner,
    version: 1,
  };
  const table = { records: [{ key: owner, value: doc }] };
  const prior = referenceCards(doc, owner);
  const links = new Set(cards.map((c) => c.kind + "/" + c.singleBookRow));
  if (prior.some((c) => c.kind!=="词库"&&!links.has(c.kind + "/" + c.singleBookRow))) {
    // Earlier imports preserved reference data verbatim without an editable mapping.
    if (story) throw Error("故事线关联的旧参考卡尚未映射，请重新导入原文件");
    return original && JSON.parse(JSON.stringify(original));
  }
  const local = cards.map(({ singleBookRow, ...card }) => ({
    ...card,
    referenceId: singleBookRow,
  }));
  const previous=new Set((doc.outlineNodes??[]).map((row:Row)=>row.id));
  referenceWriter(table)(owner,local,true,story,materials);
  const added=(doc.outlineNodes??[]).filter((r:Row)=>r.nodeType===1&&!previous.has(r.id));
  for(const c of cards)if(c.kind==="大纲"&&c.singleBookRow===undefined)c.singleBookRow=added.shift()?.id;
  // The writers order their rows to match the active directory of each kind.
  const projected = referenceCards(doc, owner);
  linkPortableWords(cards,projected);
  for (const kind of ["角色", "设定", "时间线"] as const) {
    const rows = projected.filter((c) => c.kind === kind);
    const local = cards.filter((c) => c.kind === kind);
    if (local.length !== rows.length) throw Error();
    local.forEach((c, i) => {
      c.singleBookRow = rows[i].singleBookRow;
      // This transfer just assigned a new namespace. Do not let a temporary
      // local number or an ID from an unrelated archive override that mapping.
      delete c.materialId;
      if(rows[i].material)c.material={...rows[i].material};
      if(kind==="角色"&&c.links){
        const meta=rows[i].material?.relations;
        c.links=c.links.map(({materialId,...link})=>link);
        if(meta)c.material!.relations=meta.map(r=>{
          const pos=rows.findIndex(x=>x.node===r.to);
          return {...r,to:local[pos].node!};
        });
      }
      delete c.storyKey;
    });
  }
  for(const c of cards.filter(c=>c.kind==="大纲")){
    const node=projected.find(r=>r.kind==="大纲"&&r.singleBookRow===c.singleBookRow);
    if(node){c.material=node.material;delete c.materialId}
  }
  const { bookId, version, updatedAt, ...payload } = doc;
  if (
    original ||
    Object.values(payload).some((list) => Array.isArray(list) && list.length)
  )
    return payload;
}
