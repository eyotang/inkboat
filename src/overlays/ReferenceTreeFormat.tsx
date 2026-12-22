import { View,Text,signal,type Signal } from "nsh";
import {
 Button,clearNodes,unsetAllMarks,toggleList,toggleMark,setBlockType,toggleWrap,command,
 addColumnAfter,addColumnBefore,addRowAfter,addRowBefore,deleteColumn,deleteRow,deleteTable,mergeOrSplit,toggleHeaderRow,insertTable,
 goToNextCell,goToPreviousCell,setNodeAttribute,deleteRange,chain,
 type RichCommand,type RichEditorSession
} from "nsh/base";
import { pictureType } from "../core/referenceTreeRichTypes";
import {feedback} from "../ui/Action";
export type FormatPanel=""|"format"|"heading"|"color"|"backgroundColor"|"table"|"grid"|"image";
export type FormatProps={
 editor:RichEditorSession;
 refresh:()=>number;
 panel:Signal<FormatPanel>;
 run:(command:RichCommand)=>void;
 pick:()=>void;
};
const palette=["#2a2623","#9d3e31","#d17028","#cfab40","#417961","#427aa0","#785599","#b67193","#d5d2cf","#ffffff"];
export function ReferenceTreeFormat(p:FormatProps & {bubble?:boolean}){
 const {editor,run}=p, menu=signal<FormatPanel>("format");
 const panel=p.bubble?menu:p.panel;
 const active=(s:string)=>{p.refresh();return editor.isActive(s)};
 const selected=()=>{p.refresh();return editor.selection.anchor};
 const btn=(id:string,text:string,label:string,act:()=>void,lit=false,disabled=false)=>
 <Button class={"rounded items-center justify-center px-1 min-w-[23px] h-[25px] hover:bg-[#9b816726]"+feedback}
  style={{backgroundColor:lit?"#a86a4c30":undefined,opacity:disabled?0.4:1}}
  accessibilityLabel={label} testID={"ref-"+(p.bubble?"float-":"")+id} disabled={disabled} onPress={act}>
  <Text class="text-xs text-[#42372b] dark:text-[#ece3d4]" style={{fontWeight:id==="bold"?"bold":"normal",fontStyle:id==="italic"?"italic":"normal",textDecorationLine:id==="strike"?"line-through":id==="underline"?"underline":"none"}}>{text}</Text>
 </Button>;
 const enter=(id:FormatPanel)=>()=>panel.set(id);
 const cmd=(id:string,label:string,action:RichCommand)=>btn(id,label,label,()=>run(action));
 const mark=(id:string,text:string,name:string)=>btn(id,text,name,()=>run(toggleMark(id)),active(id));
 const back=()=>btn("back","‹","返回格式",enter("format"));
 const extra=()=>{
  p.refresh();
  return [
   mark("italic","I","斜体"),mark("underline","U","下划线"),
   btn("quote","引用","引用",()=>run(toggleWrap("blockquote")),active("blockquote")),
   btn("ordered","1.","编号",()=>run(toggleList("orderedList","listItem")),active("orderedList")),
   btn("table",active("table")?"表格操作":"表格","表格",enter(active("table")?"table":"grid")),
   btn("image","图片","插入图片",p.pick),
   btn("undoEdit","↶","撤销编辑",()=>run({command:"undo"}),false,!editor.undoDepth),
   btn("redoEdit","↷","重做编辑",()=>run({command:"redo"}),false,!editor.redoDepth),
  ];
 };
 const contents=()=>{
  p.refresh();
  if(panel()==="image"&&active(pictureType)){
   const pos=selected()!, size=editor.nodeAt(pos)?.attrs?.size;
   return [back(),...[30,50,100].map(n=>btn("width"+n,n+"%","图片宽度 "+n+"%",()=>run(setNodeAttribute(pos,"size",n+"%")),size===n+"%")),
     btn("replace","替换","替换图片",p.pick),btn("deleteImage","移除","删除图片",()=>{run(deleteRange({from:pos,to:pos+1}));panel.set("format")})];
  }
  if(panel()==="grid"){
    return [back(),...[[2,2],[3,2],[3,3],[4,3],[4,4],[5,4]].map(([rows,cols])=>btn("grid-"+rows+"-"+cols,rows+"×"+cols,rows+" 行 "+cols+" 列",()=>{run(insertTable({rows,cols,withHeaderRow:true}));panel.set("table")}))];
  }
  if(panel()==="table"&&active("table"))return [
    back(),cmd("rowBefore","上插行",addRowBefore()),cmd("rowAfter","下插行",addRowAfter()),
    cmd("columnBefore","左插列",addColumnBefore()),cmd("columnAfter","右插列",addColumnAfter()),
    cmd("dropRow","删行",deleteRow()),cmd("dropColumn","删列",deleteColumn()),cmd("header","表头",toggleHeaderRow()),
    cmd("merge","合并/拆分",mergeOrSplit()),cmd("prev","前一格",goToPreviousCell()),cmd("next","后一格",goToNextCell()),
    btn("removeTable","删除表格","删除表格",()=>{run(deleteTable());panel.set("format")})];
  if(panel()==="heading")return [back(),...["正文","H1","H2","H3","H4","H5"].map((name,i)=>btn("h"+i,name,i?i+" 级标题":"正文段落",()=>{run(i?setBlockType("heading",{level:i}):setBlockType("paragraph"));panel.set("format")},editor.isActive(i?"heading":"paragraph",i?{level:i}:undefined)))];
  if(panel()==="color"||panel()==="backgroundColor"){
    const property=panel();
    return [back(),...palette.map((color,i)=><Button class="w-5 h-5 border rounded border-[#90807055]" style={{backgroundColor:color}} accessibilityLabel={(property==="color"?"文字颜色":"文字底色")+color} testID={"ref-"+(p.bubble?"float-":"")+property+"-"+i} onPress={()=>run(command("setTextStyle",{[property]:color}))}/>),
      btn("resetColor","默认","恢复默认颜色",()=>run(command("setTextStyle",{[property]:null})))];
  }
  return [
    btn("heading","H⌄","标题",enter("heading"),active("heading")),
    btn("list","≡","项目符号",()=>run(toggleList("bulletList","listItem")),active("bulletList")),
    mark("bold","B","加粗"),mark("strike","S","删除线"),
    btn("color","A⌄","文字颜色",enter("color")),
    btn("background","▧","背景颜色",enter("backgroundColor")),
    btn("clear","Tx","清除格式",()=>run(chain([unsetAllMarks(),clearNodes()]))),
    ...(!p.bubble?extra():[])];
 };
 return <View testID={p.bubble?"ref-bubble":"ref-tools"} class={p.bubble?"flex-row flex-wrap items-center p-1 border border-[#bba78040] shadow-lg rounded bg-[#fffefa] dark:bg-[#393530]":"flex-row flex-wrap items-center border-y border-[#8f816e20] bg-[#a385630d] px-1 py-1"} style={{maxWidth:p.bubble?262:undefined,gap:1}}>{contents()}</View>;
}
