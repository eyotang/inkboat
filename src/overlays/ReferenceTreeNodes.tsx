import { Image,Text,View,signal,effect,cleanup } from "nsh";
import { Button,defineExtension,StarterKit,TableKit,createRichEditor,setNodeSelection,type RichNodeViewProps,type RichNodeJSON } from "nsh/base";
import { lockedType,localPicture,pictureType,richTypes } from "../core/referenceTreeRichTypes";
import { richDocument } from "../core/referenceTreeRich";
import type { Card } from "../core/cards";

function Picture(p:{node:RichNodeViewProps;width:()=>number}) {
 const src=()=>localPicture(p.node.node.attrs.src);
 const ratio=signal(0);
 effect(()=>{
   const value=src();
   ratio.set(0);
   if(!value)return;
   let active=true;
   cleanup(()=>active=false);
   Image.getSize(value).then(dim=>{
     if(active&&dim.width>0&&dim.height>0)ratio.set(Math.min(5,dim.height/dim.width));
   }).catch(()=>{});
 });
 const width=()=>{
   const full=Math.max(68,p.width()-34);
   const value=String(p.node.node.attrs.size);
   return Math.max(30,Math.min(full,(parseInt(value)||100)*(value.endsWith("%")?full/100:1)));
 };
 return <Button testID="ref-picture" accessibilityLabel="选择插图" class="rounded border" style={{width:width(),height:ratio()?Math.max(24,Math.round(width()*ratio())):44,borderColor:p.node.selected?"#985644":"transparent"}} onPress={()=>{
   const pos=p.node.getPos(); if(pos==null)return;
   p.node.editor.run(setNodeSelection(pos));
   p.node.editor.focus();
 }}>
  {src()&&ratio()?<Image src={src()} class="flex-1 w-full" style={{objectFit:"contain"}}/>:<View class="bg-[#9b87741a] items-center justify-center flex-1"><Text class="line-clamp-2 text-xs text-[#796b59] dark:text-[#c3baac]">{String(p.node.node.attrs.alt||"插图")}{src()?"":" · 链接未加载"}</Text></View>}
 </Button>
}
const globalAttrs=(types:string[])=>defineExtension({name:"referenceSource",addGlobalAttributes:()=>[{types,attributes:{sid:{default:null,parseHTML:false,renderHTML:false,keepOnSplit:false}}}]});
function object(name:string,inline:boolean,view:(node:RichNodeViewProps)=>ReturnType<typeof View>){
 const picture=name===pictureType;
 const hidden={default:null,parseHTML:false,renderHTML:false};
 return defineExtension({name,node:{
   group:inline?"inline":"block",inline,atom:true,selectable:true,
   attrs:picture?{sid:hidden,src:hidden,alt:{default:""},size:{default:"100%"}}:{sid:hidden,label:{default:"已保留原格式"}},
   renderText:picture?"[{alt}]":"[{label}]",
   toDOM:[inline?"span":"div",{}],
 },addNodeView:()=>view});
}
export function openReference(card:Card,width:()=>number){
 const mapping=richDocument(card);
 const snippet=(p:RichNodeViewProps)=><View class="bg-[#9585711c] p-1 rounded" style={{maxWidth:Math.max(88,width()-40)}}><Text class="text-xs line-clamp-2 text-[#796b59] dark:text-[#c3baac]">{p.node.attrs.label}</Text></View>;
 const editor=createRichEditor({
   extensions:[
     StarterKit.configure({image:false,trailingNode:false,link:{autolink:false,openOnClick:false,linkOnPaste:false},typography:false}),
     TableKit.configure({table:{resizable:true,fullWidth:true,cellMinWidth:36}}),
     globalAttrs(richTypes),
     object(pictureType,true,n=><Picture node={n} width={width}/>),
     object(lockedType,true,snippet), object("refBlock",false,snippet),
   ],doc:mapping.doc,
 });
 try{
   const doc=editor.getJSON();
   mapping.prime(doc);
   // Unsupported or ill-formed structures must never silently disappear
   // during schema normalization.
   const inspect=(n:RichNodeJSON):unknown=>[n.type,n.text,n.attrs?.sid,n.marks?.map(m=>m.type+":"+(m.attrs?.sid??"")).sort()??[],(n.content??[]).map(inspect)];
   if(JSON.stringify(inspect(doc))!==JSON.stringify(inspect(mapping.doc)))throw Error("无法完整载入内容");
   return {editor,write:mapping.write};
 }catch(error){editor.dispose();throw error}
}
