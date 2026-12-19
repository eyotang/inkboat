import { book, chapter, decode } from "./library.ts";
type Row = Record<string, any>;
export async function legacy(query: (sql:string)=>Promise<Row[]>, source: string) {
  const check = await query("PRAGMA quick_check");
  if (check.length !== 1 || check[0].quick_check !== "ok") throw Error("数据库异常");
  const rows = async (table:string, order:string) => {
    const result: Row[] = [];
    for (;;) {
      const part = await query("SELECT * FROM "+table+" ORDER BY "+order+" LIMIT 20 OFFSET "+result.length);
      result.push(...part);
      if (part.length < 20) return result;
    }
  };
  const books = await rows("local_books","id");
  const volumes = await rows("local_volumes","sortNo,id");
  const chapters = await rows("local_chapters","sortNo,id");
  const drafts = await rows("chapter_contents","rowid");
  const versions = await rows("chapter_versions","createdAt DESC,rowid");
  const same = (a:unknown,b:unknown)=>String(a)===String(b);
  const result = books.filter(r=>r.deletedAt==null).map(r=>{
    const vols = volumes.filter(v=>same(v.bookId,r.id)&&v.deletedAt==null);
    const items = chapters.filter(c=>same(c.bookId,r.id)&&c.deletedAt==null);
    const b = {...book(1), name:r.title, notes:JSON.parse(r.payload).summary??"",
      volumeNames:vols.map(v=>JSON.parse(v.payload).title),legacy:{source,book:r,volumes:vols}};
    b.chapters=[];
    for(const v of vols) for(const row of items.filter(i=>same(i.volumeId,v.id))){
      const records = drafts.filter(d=>same(d.bookId,r.id)&&same(d.chapterId,row.id));
      if(records.length!==1) throw Error("正文缺失或多版本");
      const draft=JSON.parse(records[0].payload);
      if(records[0].conflict || draft.conflict || draft.workflowPreview) throw Error("冲突稿");
      const history=versions.filter(h=>same(h.chapterId,row.id));
      const c={...chapter(1),volume:JSON.parse(v.payload).title,title:JSON.parse(row.payload).title,
        formatted:draft.contentJson?.type==="doc" && draft.contentJson.content?.length ? {body:draft.textContent,doc:draft.contentJson}:null,
        formats:history.map(h=>{const v=JSON.parse(h.payload);return v.contentJson?.type==="doc" && v.contentJson.content?.length?{body:v.textContent,doc:v.contentJson}:null;}),
        body:draft.textContent,rich:draft.contentJson??null,history:history.map(h=>JSON.parse(h.payload).textContent),
        legacy:{chapter:row,draft:records[0],versions:history}};
      b.chapters.push(c);
    }
    if(b.chapters.length!==items.length) throw Error("缺卷");
    if(!items.length)b.chapters.push(chapter(1));
    return b;
  });
  return decode(JSON.stringify({books:result,index:0}));
}
