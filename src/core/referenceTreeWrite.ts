import { setAttr,setCss,escapeHtml } from "./referenceTreeHtml.ts";
import { type Source,type Part,type Mark,type Revision,localPicture,pictureType,lockedType } from "./referenceTreeRichTypes.ts";
const tags:Record<string,string>={paragraph:"p",blockquote:"blockquote",bulletList:"ul",orderedList:"ol",listItem:"li",table:"table",tableRow:"tr",tableCell:"td",tableHeader:"th",horizontalRule:"hr",codeBlock:"pre",hardBreak:"br",bold:"strong",italic:"em",underline:"u",strike:"s",highlight:"mark",textStyle:"span",code:"code",subscript:"sub",superscript:"sup",link:"a"};
const unsafe=()=>{throw Error("暂不支持此格式，已保留原稿")};
const safe=(v:unknown)=>typeof v==="string"&&/^[#\w\-.,%()\s\u3400-\u9fff]+$/.test(v)&&!/url\s*\(/i.test(v)?v:"";
const splits=(node:Part)=>["listItem","tableCell","tableHeader","blockquote"].includes(node.type);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function referenceWriter(initial:Revision,rich:boolean,sources:Map<number,Source>){
 const source=(p:Mark)=>sources.get(Number(p.attrs?.sid));
 let pristine="";
 function prime(doc:Part){
   pristine=JSON.stringify(doc);
   const visit=(node:Part)=>{
     const original=source(node);
     if(original && node.type===original.node.type){
       original.original=JSON.stringify(node);
       original.node=node;
     }
     for(const child of node.content??[])visit(child);
   };
   visit(doc);
 }
 function pair(n:Mark):[string,string]{
    const s=source(n), old=s?.node.attrs??{}, attrs=n.attrs??{};
    const key=n.type;
    const tag=key==="heading"?"h"+Math.max(1,Math.min(6,Number(attrs.level)||2)):tags[key];
    if(!tag||!Object.hasOwn(tags,key)&&key!=="heading")return unsafe();
    const retained=s&&s.node.type===key&&(key!=="heading"||old.level===attrs.level);
    let start=retained?s.html.open:"<"+tag+">",end=retained?s.html.end:"</"+tag+">";
    if(key==="table"){
      start=(retained?start:'<table style="width: 100%;">')+(s?.prefix??"<tbody>");
      if(!s)end="</tbody>"+end;
    }
    if(key==="tableHeader"||key==="tableCell"){
      if(!retained||attrs.colspan!==old.colspan)start=setAttr(start,"colSpan",attrs.colspan??1);
      if(!retained||attrs.rowspan!==old.rowspan)start=setAttr(start,"rowSpan",attrs.rowspan??1);
      if(!retained||!same(old.colwidth,attrs.colwidth))start=setAttr(start,"width",Array.isArray(attrs.colwidth)?attrs.colwidth[0]:"auto");
    }
    if(key==="tableRow"&&attrs.height!==old.height&&attrs.height!=null)start=setAttr(start,"height",attrs.height);
    if(key==="orderedList"&&Number(attrs.start)>1&&attrs.start!==old.start)start=setAttr(start,"start",attrs.start);
    if(key==="textStyle"|| key==="highlight"){
      for(const [a,name] of Object.entries({color:key==="highlight"?"background-color":"color",backgroundColor:"background-color",fontFamily:"font-family",fontSize:"font-size"}))
       if((attrs[a]??null)!==(old[a]??null))start=setCss(start,name,safe(attrs[a]));
    }
    if((attrs.textAlign??null)!==(old.textAlign??null))start=setCss(start,"text-align",safe(attrs.textAlign));
    if(key==="link"&&!retained&&typeof attrs.href==="string"&&/^https?:\/\//i.test(attrs.href))start=setAttr(start,"href",attrs.href);
    if(key==="codeBlock"&&!retained)return ["<pre><code>","</code></pre>"];
    return [start,end];
 }
 function image(p:Part,s?:Source){
   const a=p.attrs??{},old=s?.node.attrs??{},src=localPicture(a.src);
   if(!s&&!src)return unsafe();
   let open=s?.html.open??'<img data-href=""/>';
   if(!s||a.src!==old.src){
     if(!src)return unsafe();
     open=setAttr(open,"src",src);
   }
   if(!s||a.alt!==old.alt)open=setAttr(open,"alt",a.alt??"");
   if(!s||a.size!==old.size){
     open=setAttr(setAttr(open,"width",null),"height",null);
     open=setCss(setCss(open,"height",""),"width",safe(a.size)||"100%");
   }
   return open;
 }
 function inline(children:Part[]){
   let out="",stack:Mark[]=[];
   const until=(length:number)=>{while(stack.length>length)out+=pair(stack.pop()!)[1]};
   for(const child of children){
     const marks=child.marks??[];
     let i=0;
     while(i<stack.length&&i<marks.length&&same(stack[i],marks[i]))i++;
     until(i);
     for(;i<marks.length;i++){
       out+=pair(marks[i])[0]; stack.push(marks[i]);
     }
     out+=writeNode(child);
   }
   until(0);
   return out;
 }
 function writeNode(p:Part):string{
   if(p.type==="text")return escapeHtml(p.text??"");
   const s=source(p);
   if(s?.original&&s.original===JSON.stringify(p))return s.html.raw;
   if(p.type===lockedType||p.type==="refBlock")return s?.html.raw??unsafe();
   if(p.type===pictureType)return image(p,s);
   if(p.type==="horizontalRule"||p.type==="hardBreak")return s?.html.raw??(p.type==="hardBreak"?"<br>":"<hr>");
   const [start,end]=pair(p),children=p.content??[];
   let inside:string;
   if(["paragraph","heading","codeBlock"].includes(p.type)){
     inside=inline(children);
     if(!inside&&p.type==="paragraph")inside="<br>";
   }else if(p.type==="table"&&s){
     // Preserve the authored table sections and any caption/column hints.
     // A newly inserted row follows the surrounding section.
     let section:Source["section"];
     inside="";
     for(const [i,row] of children.entries()){
       const rowSource=source(row);
       const next=rowSource?rowSource.section:(section??source(children.slice(i+1).find(r=>source(r))??row)?.section);
       if(next!==section){
         inside+=(section?.end??"")+(next?.open??"");
         section=next;
       }
       inside+=writeNode(row);
     }
     inside+=section?.end??"";
   }else if(splits(p)){
     // WangEditor expects inline children in cells/list items, not Tiptap's
     // generated paragraph wrappers. Keep explicit source paragraphs intact.
     inside=children.map((child,i)=>child.type==="paragraph"&&!source(child)?(i?"<br>":"")+inline(child.content??[]):writeNode(child)).join("");
   }else inside=children.map(writeNode).join("");
   return start+inside+end;
 }
 function write(doc:Part):Revision {
    if(JSON.stringify(doc)===pristine)return initial;
    const children=doc.content??[];
    if(!rich&&children.every(c=>c.type==="paragraph"&&!c.attrs?.textAlign&&c.content?.every(t=>t.type==="text"&&!t.marks?.length)!==false))
      return {content:children.map(c=>c.content?.map(t=>t.text).join("")??"").join("\n"),plain:true};
    return {content:children.map(writeNode).join(""),plain:false};
 }
 return {prime,write};
}
