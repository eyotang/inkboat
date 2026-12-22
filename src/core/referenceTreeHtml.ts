// WangEditor HTML is data, never a web view. Preserve each source slice for
// untouched blocks, including markup an NSH editor cannot understand.
export type HtmlNode = {
  name: string;
  open: string;
  end: string;
  raw: string;
  children: HtmlNode[];
};
const names: Record<string, string> = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: "\u00a0",
  mdash: "—", ndash: "–", hellip: "…", copy: "©", middot: "·",
  ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", emsp: "　", ensp: " ",
};
export function decodeEntities(text: string) {
  return text.replace(/&(#x[a-f\d]{1,6}|#\d{1,7}|[a-z]{2,12});/gi,(token,key:string)=>{
    if (!key.startsWith("#")) return Object.hasOwn(names,key) ? names[key] : token;
    const n=Number(key.slice(1).replace(/^x/i,"0x"));
    return n>0 && n<=0x10ffff && !(n>=0xd800&&n<=0xdfff) ? String.fromCodePoint(n) : token;
  });
}
export const escapeHtml=(text:string)=>text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const attribute=(text:string)=>escapeHtml(text).replace(/"/g,"&quot;");
const attributes=/\s+([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;
export function attr(node: HtmlNode, name:string) {
  for(const m of node.open.matchAll(attributes))
    if(m[1].toLowerCase()===name) return decodeEntities(m[2]??m[3]??m[4]??"");
  return "";
}
export function setAttr(open:string,name:string,value:unknown) {
  const next=value==null?"":' '+name+'="'+attribute(String(value))+'"';
  for(const m of open.matchAll(attributes))
    if(m[1].toLowerCase()===name.toLowerCase()) return open.slice(0,m.index)+next+open.slice(m.index!+m[0].length);
  return open.replace(/\/?>(?=$)/,m=>next+m);
}
export function css(n:HtmlNode, prop:string) {
  const match=attr(n,"style").split(";").find(v=>v.split(":")[0].trim().toLowerCase()===prop);
  return match?.slice(match.indexOf(":")+1).trim()??"";
}
export function setCss(open:string,prop:string,value:string) {
  const style=attr({open} as HtmlNode,"style").split(";").filter(v=>v.trim()&&v.split(":")[0].trim().toLowerCase()!==prop);
  if(value)style.push(prop+": "+value);
  return setAttr(open,"style",style.length?style.join(";")+";":null);
}
const single=new Set(["br","hr","img","input","wbr","source","meta","link","col","area","base","track","param","embed"]);
const token=/<\/?[a-z][\w:-]*(?:[^<>"']|"[^"]*"|'[^']*')*>/iy;
export function elements(raw:string) {
  const root:HtmlNode={name:"doc",open:"",raw,end:"",children:[]};
  const stack=[{node:root,start:0}];
  let at=0, count=0;
  while(at<raw.length){
    if(stack.length>64 || ++count>100000)throw Error("内容结构过大");
    const parent=stack[stack.length-1].node;
    if(raw[at]!=="<"){
      const index=raw.indexOf("<",at), end=index<0?raw.length:index;
      parent.children.push({name:"",raw:raw.slice(at,end),open:"",end:"",children:[]});
      at=end;
      continue;
    }
    if(raw.startsWith("<!--",at)){
      const end=raw.indexOf("-->",at+4);
      if(end<0)throw Error("批注不完整");
      parent.children.push({name:"comment",raw:raw.slice(at,end+3),open:"",end:"",children:[]});
      at=end+3;
      continue;
    }
    token.lastIndex=at;
    const m=token.exec(raw);
    if(!m)throw Error("标签格式不完整");
    const open=m[0],name=open.match(/^<\/?([\w:-]+)/)![1].toLowerCase(),start=at;
    at+=open.length;
    if(open[1]==="/"){
      if(name!==parent.name || stack.length===1)throw Error("标签未配对");
      parent.end=open;
      parent.raw=raw.slice(stack.pop()!.start,at);
    }else{
      const node={name,open,end:"",raw:open,children:[]};
      parent.children.push(node);
      if(!single.has(name)&&!open.endsWith("/>"))stack.push({node,start});
    }
  }
  if (stack.length!==1)throw Error("标签未闭合");
  return root;
}
export function textOnly(n:HtmlNode):string{
  if(!n.name)return decodeEntities(n.raw);
  if(["script","style","template","comment"].includes(n.name))return "";
  if(n.name==="br")return "\n";
  if(n.name==="img")return "";
  const items=n.children;
  if(n.name==="p"&&items.length===1&&items[0].name==="br")return "";
  if(n.name==="tr")return items.filter(c=>c.name==="td"||c.name==="th").map(textOnly).join("\t");
  let s="", newline=false;
  for(const child of items){
    if(!child.name&&!child.raw.trim()&&newline)continue;
    const block=/^(?:p|div|h[1-6]|ul|ol|li|table|tr|tbody|thead|tfoot|blockquote|pre)$/.test(child.name);
    if(newline || (block&&s))s+="\n";
    s+=textOnly(child);
    newline=block;
  }
  return s;
}

// Model-facing projections never include image bytes, link destinations,
// scripts, or a local source URI. The stored card stays untouched.
export function referenceProjection(value:string){
 if(!/<(?:img|iframe|audio|video|a|script|style|figure|object|embed|source)\b|\b(?:src|href)\s*=|data:image\//i.test(value))return value;
 try{
   return textOnly(elements(value))
     .replace(/data:image\/[^\s"'<>]+/gi,"")
     .replace(/\u00a0/g," ");
 }catch{
   // Malformed markup cannot safely be split into display text and attributes.
   return "";
 }
}
