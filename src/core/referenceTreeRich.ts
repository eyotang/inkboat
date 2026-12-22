import type { Card } from "./cards.ts";
import { isRichReference } from "./referenceTreeText.ts";
import { attr, css, elements, textOnly, decodeEntities, type HtmlNode } from "./referenceTreeHtml.ts";
import { referenceWriter } from "./referenceTreeWrite.ts";

import {type Mark,type Part,type Source,richRevision,localPicture,pictureType,lockedType} from "./referenceTreeRichTypes.ts";
const markTags:Record<string,string>={strong:"bold",b:"bold",em:"italic",i:"italic",u:"underline",s:"strike",strike:"strike",del:"strike",span:"textStyle",a:"link",sup:"superscript",sub:"subscript",code:"code",mark:"highlight"};
const props=(n:HtmlNode)=>Object.fromEntries([["color","color"],["backgroundColor","background-color"],["fontFamily","font-family"],["fontSize","font-size"]].flatMap(([k,prop])=>{
 const v=css(n,prop);
 return v&&v.length<=80&& !/[<>;]|url\s*\(/i.test(v)?[[k,v]]:[];
}));
const blockName=/^(?:p|div|h[1-6]|ul|ol|li|table|blockquote|pre|hr|section|figure)$/;
const significant=(nodes:HtmlNode[])=>nodes.filter(n=>n.name||n.raw.trim());
const compact=(node:HtmlNode)=>!node.children.some(c=>blockName.test(c.name));
const text=(s:string):Part=>({type:"text",text:s});
export const paragraph=(s:string):Part=>({type:"paragraph",content:s?[text(s)]:[]});
const positive=(s:string,max:number)=>/^\d+(px)?$/.test(s)&&parseInt(s)>0&&parseInt(s)<=max?parseInt(s):undefined;
export function richDocument(c:Card) {
 const initial=richRevision(c), rich=isRichReference(c);
 const sources=new Map<number,Source>();
 let serial=0;
 function keep(h:HtmlNode,node:Part,other:Partial<Source>={}){
   node.attrs={...node.attrs,sid:++serial};
   sources.set(serial,{html:h,node,...other});
   return node;
 }
 function lock(h:HtmlNode,inline:boolean){
   return keep(h,{type:inline?lockedType:"refBlock",attrs:{label:textOnly(h).trim().slice(0,64)||"已保留 "+h.name}});
 }
 function picture(h:HtmlNode){
   const size=css(h,"width")||attr(h,"width");
   return keep(h,{type:pictureType,attrs:{src:localPicture(attr(h,"src")),alt:attr(h,"alt"),size:/^(?:[1-9]\d?|100)%$/.test(size)?size:positive(size,8192)?parseInt(size)+"px":"100%"}});
 }
 function inlines(items:HtmlNode[],marks:Mark[]=[]):Part[]{
  const out:Part[]=[];
  for(const h of items) {
    let node:Part;
    if(!h.name)node=text(decodeEntities(h.raw));
    else if(h.name==="br")node=keep(h,{type:"hardBreak"});
    else if(h.name==="img")node=picture(h);
    else if(Object.hasOwn(markTags,h.name)&&!marks.some(m=>m.type===markTags[h.name])&&h.children.length&&compact(h)){
      const type=markTags[h.name], attrs=type==="textStyle"?props(h):type==="link"?{href:"",title:attr(h,"title")||null}:type==="highlight"?{color:css(h,"background-color")||null}:{};
      const mark=keep(h,{type,attrs});
      out.push(...inlines(h.children,[...marks,mark]));
      continue;
    }else node=lock(h,true);
    out.push(marks.length?{...node,marks}:node);
  }
  return out;
 }
 function line(h:HtmlNode){
   const empty=h.children.length===1&&h.children[0].name==="br";
   return empty?[]:inlines(h.children);
 }
 function table(h:HtmlNode){
   const parts=significant(h.children);
   const sections=new Map<HtmlNode,HtmlNode>();
   const rows:HtmlNode[]=[];
   let prefix="";
   for (const part of parts) {
     if(!rows.length&&["caption","colgroup","col"].includes(part.name)){
       prefix+=part.raw;
     }else if(["thead","tbody","tfoot"].includes(part.name)){
       const children=significant(part.children);
       if(!children.length)return lock(h,false);
       for (const row of children){
         rows.push(row);
         sections.set(row,part);
       }
     }else rows.push(part);
   }
   if(!rows.length||rows.length>512||rows.some(row=>row.name!=="tr"))return lock(h,false);
   const content:Part[]=[], grid:number[]=[];
   let cols=0;
   for(const row of rows){
     const cells=significant(row.children), children:Part[]=[];
     if(!cells.length || cells.some(cell=>!["td","th"].includes(cell.name)))return lock(h,false);
     let x=0;
     for(const cell of cells){
       const colspan=positive(attr(cell,"colspan")||"1",64), rowspan=positive(attr(cell,"rowspan")||"1",512);
       while(grid[x])x++;
       if(!colspan||!rowspan || x+colspan>64 || grid.slice(x,x+colspan).some(Boolean))return lock(h,false);
       for(let j=0;j<colspan;j++)grid[x++]=rowspan;
       const width=positive(attr(cell,"width")||css(cell,"width"),2048);
       const attrs={colspan,rowspan,...(width&&colspan===1?{colwidth:[width]}:{})};
       children.push(keep(cell,{type:cell.name==="th"?"tableHeader":"tableCell",attrs,content:blocks(cell.children)}));
     }
     cols ||= grid.length;
     if(grid.length!==cols||grid.some(v=>!v))return lock(h,false);
     for(let j=0;j<cols;j++)grid[j]--;
     const height=positive(attr(row,"height")||css(row,"height"),2048);
     content.push(keep(row,{type:"tableRow",attrs:height?{height}:{},content:children},{section:sections.get(row)}));
   }
   if(grid.some(Boolean))return lock(h,false);
   return keep(h,{type:"table",content},{prefix});
 }
 function block(h:HtmlNode):Part{
   if(h.name==="table")return table(h);
   if(h.name==="hr")return keep(h,{type:"horizontalRule"});
   if(h.name==="blockquote")return keep(h,{type:"blockquote",content:blocks(h.children)});
   if(h.name==="pre"){
     const code=textOnly(h);
     return keep(h,{type:"codeBlock",content:code?[text(code)]:[]});
   }
   if(h.name==="ul"||h.name==="ol"){
     const rows=significant(h.children);
     if(!rows.length||rows.some(row=>row.name!=="li"))return lock(h,false);
     const content=rows.map(row=>{
       const items=blocks(row.children);
       if(items[0].type!=="paragraph")items.unshift(paragraph(""));
       return keep(row,{type:"listItem",content:items});
     });
     const start=positive(attr(h,"start"),999999);
     return keep(h,{type:h.name==="ul"?"bulletList":"orderedList",attrs:start?{start}:{},content});
   }
   if(/^(p|h[1-6]|div)$/.test(h.name)&&compact(h)&&!attr(h,"data-w-e-type")){
      const heading=h.name.startsWith("h"),align=css(h,"text-align");
      const attrs={...(heading?{level:Number(h.name[1])}:{}),...(/^(left|center|right|justify)$/.test(align)?{textAlign:align}:{})};
      return keep(h,{type:heading?"heading":"paragraph",attrs,content:line(h)});
   }
   return lock(h,false);
 }
 function blocks(nodes:HtmlNode[]):Part[]{
   const result:Part[]=[], pending:HtmlNode[]=[];
   const flush=()=>{
     if(significant(pending).length)result.push({type:"paragraph",content:inlines(pending)});
     pending.length=0;
   };
   for(const h of nodes){
     if(blockName.test(h.name)){
       flush();
       result.push(block(h));
     }else pending.push(h);
   }
   flush();
   return result.length?result:[paragraph("")];
 }
 const content=rich?blocks(elements(initial.content).children):initial.content.split("\n").map(paragraph);
 const doc:Part={type:"doc",content};
 return {doc,...referenceWriter(initial,rich,sources)};
}
