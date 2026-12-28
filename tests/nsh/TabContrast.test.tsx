import {open,test,expect} from "nsh/test";
import {initial,book} from "../../src/core/library";
for(const width of [500,756,1240]) for(const colorScheme of ["light","dark"] as const)
test(width+" "+colorScheme,async()=>{
  const l=initial(), other=book(2);
  l.books.push(other);
  for(const [i,b] of l.books.entries()) for(const removed of [false,true])
    b.cards.push({title:"卡",kind:"灵感",content:(i?"他书":"本书")+(removed?"废稿样本":"在用样本"),removed});
  for(const removed of [false,true]) l.inspirations.push({title:"共享卡",kind:"灵感",content:removed?"共享废稿样本":"共享在用样本",removed});
  const raw=JSON.stringify(l);
  const opt={width,height:780,colorScheme,network:{},platform:"linux" as const,storage:{"library.v1":raw,"library.v1.backup":raw}};
  const a=await open("../../App.tsx",opt);
  await a.waitFor("已保存");await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  for(const label of ["拆书工作台","拆书历史","拆书工作台"]){
    await a.press(label);
    for(const i of [0,1]){
      const id="id:studyTab"+i, selected=label===(i?"拆书历史":"拆书工作台");
      console.log("TAB",label,i,JSON.stringify([a.layout(id),a.viewStyle(id),a.accessibility(id)?.selected,a.viewStyle("id:studyMark"+i)]));
      expect(a.accessibility(id)?.selected).toBe(selected);
      expect(a.layout(id)?.clipped).toBe(false);
    }
  }
  const x=await open("../../App.tsx",opt);
  await x.waitFor("已保存");await x.press("灵感素材");
  for(const [scope,trash] of [[false,false],[true,false],[true,true],[false,true],[false,false]]){
    const s=scope?"查看全库灵感":"只看本书",t=trash?"返回在用":"查看废稿";
    expect(x.shows((scope?"仅本书":"本书及共享")+(trash?" · 废稿":" · 在用"))).toBe(true);
    for(const id of ["id:sparkScopeSwitch","id:sparkTrashSwitch","id:sparkScopeState",scope?"共 1 条":"共 2 条"]){
      const box=x.layout(id);
      console.log("BOX",id,JSON.stringify(box));
      expect(box?.clipped).toBe(false);
      expect(box!.x+box!.width<=width).toBe(true);
    }
    console.log("FILTER",s,t,JSON.stringify([x.layout(s),x.layout(t),x.viewStyle(s),x.texts().filter(v=>v.includes("共 "))]));
    expect(x.shows("本书"+(trash?"废稿样本":"在用样本"))).toBe(true);
    expect(x.shows("他书"+(trash?"废稿样本":"在用样本"))).toBe(false);
    expect(x.shows("共享"+(trash?"废稿样本":"在用样本"))).toBe(!scope);
    expect(x.shows(scope?"共 1 条":"共 2 条")).toBe(true);
    await x.press(scope===trash?s:t);
  }
  for(const id of ["id:sparkScopeSwitch","id:sparkTrashSwitch"]){
    for(let k=0;k<60&&!x.viewStyle(id)?.boxShadow;k++)await x.keyboard.press("tab");
    console.log("RING",id,JSON.stringify(x.viewStyle(id)));
    expect(!!x.viewStyle(id)?.boxShadow).toBe(true);
  }
},30000);
