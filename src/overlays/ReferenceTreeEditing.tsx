import { interfaceFont } from "../ui/typography";
import { cleanup,computed,signal,type Signal,View,Text,Image,Scroll } from "nsh";
import { Button,Input,RichEditor,setTextSelection,setNodeAttribute,type RichCommand } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { ReferenceTreeState } from "../state/referenceTree";
import type { Card } from "../core/cards";
import { themes } from "../core/skin";
import { dark,feedback } from "../ui/Action";
import { localCover } from "../core/catalog";
import { referenceText,simpleReference } from "../core/referenceTreeText";
import { pictureType } from "../core/referenceTreeRichTypes";
import { openReference } from "./ReferenceTreeNodes";
import { ReferenceTreeFormat,type FormatPanel } from "./ReferenceTreeFormat";
type Props={app:ApplicationState;m:ReferenceTreeState;card:Card};
type Draft=ReturnType<ReferenceTreeState["draft"]>;
const theme=(app:ApplicationState)=>themes[dark()?"dark":app.desk.prefs().paperTone];
export function ReferenceTreeEditing(p:Props){
 const {app,m,card}=p;
 const raw=signal(false), panel=signal<FormatPanel>("");
 const draft=computed<Draft>(previous=>{
  app.session.data();
  return previous?.current()?previous:m.draft(card);
 });
 function toggle(){
   if(!app.closing.flush())return;
   if(!raw())panel.set("");
   raw.set(!raw());
 }
 return <View class="flex-1">
  {raw()?<View class="flex-row items-center px-3 h-8">
    <Text class="flex-1 text-xs" style={{color:theme(app).secondary}}>编辑原始 HTML</Text>
    <Button class={"p-1"+feedback} onPress={toggle} testID="ref-visual"><Text class="text-xs" style={{color:theme(app).accent}}>图文编辑</Text></Button>
  </View>:null}
  <Each of={[draft()]} key={d=>d}>{read=>{
    const d=read();
    return <View class="flex-1">{raw()?<Input multiline testID="ref-source" class="flex-1 text-[13px] px-3 py-1"
      style={{color:theme(app).ink,lineHeight:21}} value={m.active()?.content??""} onChange={e=>d.save({content:e.value,plain:false})}/>
      :<Visual app={app} m={m} card={card} draft={d} panel={panel} source={toggle}/>}</View>
  }}</Each>
 </View>
}
function Visual(p:Props&{draft:Draft;panel:Signal<FormatPanel>;source:()=>void}){
 const {app,m,card,draft,panel}=p;
 const width=signal(216);
 const opened=(()=>{try{return openReference(card,width)}catch{return null}})();
 if(!opened)return <View class="flex-1 px-3">
   <Text class="text-xs py-2" style={{color:theme(app).secondary}}>原格式超出可编辑范围，已原样保留。</Text>
   <Button class={"p-1"+feedback} testID="ref-sourceMode" onPress={p.source}><Text style={{color:theme(app).accent}}>编辑源码</Text></Button>
   <Scroll class="flex-1"><Text style={{color:theme(app).ink,lineHeight:24}}>{referenceText(card)}</Text></Scroll>
 </View>;
 const {editor,write}=opened;
 let alive=true, composing=false, last=editor.revision;
 const revision=signal(0);
 const refresh=()=>revision.update(n=>n+1);
 const current=()=>alive&&draft.current();
 const blocked=()=>!current()||composing||editor.composing;
 if(simpleReference(card)){
   // An unfocused plain Input placed the caret at the end on programmatic
   // typing. Preserve that behaviour after switching to a rich session.
   const value=editor.getText(),end=Array.from(value).length+value.split("\n").length;
   try{editor.run(setTextSelection(end))}catch{}
 }
 function save(){
   if(!current())return false;
   refresh();
   if(editor.revision===last)return true;
   try{
     const next=write(editor.getJSON());
     last=editor.revision;
     return draft.save(next);
   }catch{
     m.notice.set("当前格式无法保存，请撤销该操作");
     panel.set("format");
     return false;
   }
 }
 cleanup(app.closing.beforeLeave(()=>!current()||(!blocked()&&save())));
 cleanup(()=>{
   alive=false;
   if(composing)app.closing.composing.set(false);
   editor.dispose();
 });
 function run(command:RichCommand){
   if(blocked())return;
   try{
     if(!editor.run(command))m.notice.set("请选择可用的文字或单元格");
     else {m.notice.set("");save()}
     if(current())editor.focus();
   }catch{m.notice.set("此位置无法执行该操作")}
 }
 function changed(){
   if(!current())return;
   refresh();
   if(editor.isActive(pictureType))panel.set("image");
   else if(panel()==="image")panel.set("");
 }
 async function picture(bytes?:Uint8Array){
   if(blocked())return;
   const before=editor.revision;
   const selection=editor.selection;
   const replace=editor.isActive(pictureType)&&selection.type==="node";
   try{
     const src=bytes?localCover(bytes):await m.picture();
     if(!current()||!src)return;
     const size=await Image.getSize(src);
     if(!current())return;
     if(!size.width||!size.height)throw Error();
     if(blocked()||editor.revision!==before){m.notice.set("资料或选区已变化，请重新插图");return}
     if(replace&&selection.anchor!=null)run(setNodeAttribute(selection.anchor,"src",src));
     else if(editor.insertContent({type:pictureType,attrs:{src,alt:"插图",size:"100%"}})){
        save(); editor.focus();
     }else throw Error();
   }catch{
     if(current())m.notice.set("请选择 2 MB 以内的 PNG 或 JPEG 图片");
   }
 }
 const selected=()=>{
  revision();if(!alive||panel())return false;
  const s=editor.selection;
  return s.type==="all"||(s.type==="text"&&s.head!==s.anchor)
 };
 const ink=()=>theme(app).ink;
 return <View class="group flex-1" testID="ref-rich" onLayout={e=>width.set(Math.floor(e.bounds.size.width))}>
   {panel()?<View>
     <ReferenceTreeFormat editor={editor} refresh={revision} panel={panel} run={run} pick={()=>void picture()}/>
     <View class="px-2 flex-row justify-between items-center">
       <Button class={"h-6 justify-center"+feedback} testID="ref-sourceMode" onPress={p.source}><Text class="text-xs" style={{color:theme(app).secondary}}>编辑源码</Text></Button>
       <Button class={"h-6 justify-center"+feedback} testID="ref-done" onPress={()=>panel.set("")}><Text class="text-xs" style={{color:theme(app).accent}}>收起</Text></Button>
     </View>
   </View>:null}
   <RichEditor editor={editor} class="flex-1" testID="ref-content" placeholder="暂无内容..."
    onChange={()=>save()} onSelectionChange={changed}
    onTableMenu={()=>panel.set("table")}
    pasteMaxSize={2097152}
    onPasteFiles={e=>{
      if(e.paste.files.length===1&&!e.paste.tooLarge.length)void picture(e.paste.files[0].data);
      else m.notice.set("请逐张粘贴 2 MB 以内的本地图片");
    }}
    onCompositionChange={e=>{
     if(!current())return;
     composing=e.composing;app.closing.composing.set(composing);
    }}
    bubbleMenu={selected()?<ReferenceTreeFormat editor={editor} refresh={revision} panel={panel} run={run} pick={()=>void picture()} bubble/>:null}
    styles={{
     content:{fontFamily:interfaceFont,fontSize:16,lineHeight:24,color:ink(),paddingHorizontal:width()<200?16:26,paddingTop:17,paddingBottom:32},
     placeholder:{color:theme(app).secondary+"99"},
     marks:{bold:{fontWeight:700},italic:{fontStyle:"italic"},underline:{textDecorationLine:"underline"},strike:{textDecorationLine:"line-through"},code:{backgroundColor:"#988e7e20"},link:{textDecorationLine:"underline",color:theme(app).accent}},
     nodes:{paragraph:{marginBottom:14},heading:{fontSize:19,fontWeight:700,lineHeight:28,marginBottom:17},"heading[level=1]":{fontSize:29,lineHeight:42},"heading[level=2]":{fontSize:24,lineHeight:36},bulletList:{paddingLeft:19},orderedList:{paddingLeft:24},blockquote:{paddingLeft:10,borderLeftWidth:3,borderLeftColor:"#99857288",marginVertical:6,backgroundColor:"#99857210"},table:{marginVertical:6},tableHeader:{fontWeight:700,backgroundColor:"#95857122",borderColor:"#9888714c",padding:3},tableCell:{borderColor:"#9888714c",padding:3}},
     selectedCell:{backgroundColor:"#a47c543b"},tableGrip:{backgroundColor:"#95857145"},tableResizeHandle:{backgroundColor:"#a67e55"}
    }}
   />
   {!panel()?<Button testID="ref-format" accessibilityLabel="图文格式" class={"absolute opacity-0 group-hover:opacity-100 focus:opacity-100 right-2 bottom-1.5 w-7 h-6 rounded border border-[#98877630] items-center justify-center hover:bg-[#93817120]"+feedback}
     style={{backgroundColor:theme(app).surface+"ee"}}
     onPress={()=>panel.set(editor.isActive(pictureType)?"image":"format")}>
      <Text class="text-[13px]" style={{color:theme(app).secondary,fontFamily:interfaceFont}}>Aa</Text>
   </Button>:null}
 </View>
}
