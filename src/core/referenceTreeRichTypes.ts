import type { Card } from "./cards.ts";
import type { HtmlNode } from "./referenceTreeHtml.ts";
export type Mark={type:string;attrs?:Record<string,unknown>};
export type Part=Mark&{text?:string; marks?:Mark[]; content?:Part[]};
export type Source={html:HtmlNode; node:Part; original?:string; prefix?:string;section?:HtmlNode};
export type Revision = {content:string;plain?:boolean};
export const richRevision=(c:Card):Revision=>({content:c.content,plain:c.material?.plainHtml});
export const richSame=(c:Card,r:Revision)=>r.content===c.content&&r.plain===c.material?.plainHtml;
export const pictureType="refPicture";
export const lockedType="refFragment";
export const richTypes=["paragraph","heading","blockquote","bulletList","orderedList","listItem","table","tableRow","tableCell","tableHeader","horizontalRule","codeBlock","hardBreak","textStyle","bold","italic","strike","underline","link","code","highlight","subscript","superscript"];
export function localPicture(src:unknown):string {
  return typeof src==="string"&&src.length<=2800000&&/^data:image\/(?:png|jpeg);base64,(?:iVBORw0KGgo|\/9j\/)[a-zA-Z\d+/]*={0,2}$/i.test(src)?src:"";
}
