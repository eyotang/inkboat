import {open,test,expect} from "nsh/test";
import {initial, book} from "../../src/core/library";
const opts={width:1100,height:900,platform:"macos" as const}, draft="id:draft", main="library.v1", copy=main+".backup";
const dayKey=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const now=new Date(),day=dayKey(now),prev=dayKey(new Date(now.getFullYear(),now.getMonth()-1,12));
const storageFor=(v:any)=>{const raw=JSON.stringify(v);return {[main]:raw,[copy]:raw}};
const launch=async(storage?:any,extra:any={})=>{
 const a=await open("../../App.tsx",{...opts,...(storage?{storage}:{}),...extra});await a.waitFor(storage?"已保存":"尚未写入");await a.press("继续写作");return a
};
const rows=(a:any)=>JSON.parse(a.storage()[main]).books[0].chapters;
const stats=(c:any,d=day)=>[c.days?.[d]??0,c.keyDays?.[d]??0,c.pasteDays?.[d]??0,c.aiDays?.[d]??0].join(",");
const report=(a:any)=>a.texts().filter((x:string)=>/^(今日概览|今日手写|本月手写|本月累计|今日累计|模型采纳 )/.test(x));
const check=(a:any,n:number,k:number,p:number,m:number)=>{
 expect(a.shows("今日概览 · 共 "+n+" 字")).toBe(true);
 expect(a.texts().some((x:string)=>x.startsWith("模型采纳 "+m+" /"))).toBe(true);
 for(const label of ["今日","本月"])expect(a.shows(label+"手写输入 "+k+" · 粘贴 "+p+" · 来源未明 "+(n-k-p-m))).toBe(true);
 expect(a.texts().some((x:string)=>x.includes("本月模型采纳 "+m+" 字 · 其他输入 "+(n-m)))).toBe(true)
};
const saved=async(a:any)=>{await a.waitFor("已保存");expect(a.storage()[main]).toBe(a.storage()[copy])};
const cold=async(a:any)=>{await saved(a);let b=await launch(a.storage());expect(b.value(draft)).toBe(a.value(draft));expect(b.requests().length).toBe(0);return b};

const prevLabel=Number(prev.slice(0,4))+" 年 "+Number(prev.slice(5,7))+" 月";
const netLine=(a:any)=>a.texts().filter((s:string)=>/^(今日概览|今日累计|今日 \d|本月累计|近 7 天|本月手写|\d{4} 年 .*日 · 其他)/.test(s));
const hasPrefix=(a:any,s:string)=>a.texts().some((t:string)=>t.startsWith(s));
const checkNet=async(a:any,n:number,g:number,ai=0)=>{
 await a.press("id:calendar-"+now.getDate());
 const stamp=now.getFullYear()+" 年 "+(now.getMonth()+1)+" 月 "+now.getDate()+" 日";
 expect(a.shows("今日概览 · 共 "+n+" 字")).toBe(true);
 expect(hasPrefix(a,"今日累计输入 "+g+" 字")).toBe(true);
 expect(hasPrefix(a,"本月累计输入 "+g+" 字 · 本月模型采纳 "+ai+" 字 · 其他输入 "+(n-ai)+"字")).toBe(true);
 expect(a.shows(stamp+" · 其他输入 "+(n-ai)+" · 模型采纳 "+ai)).toBe(true);
 expect(a.texts().some((s:string)=>s.startsWith("今日 "+n+" / 2000")&&s.includes("所选月 "+n+" /"))).toBe(true);
 expect(hasPrefix(a,"其他输入 "+(n-ai)+" / ")).toBe(true);
 expect(hasPrefix(a,"模型采纳 "+ai+" / ")).toBe(true);
};
for(const mode of ["书架再继续写作","书架搜索原书","全局搜索回首页再继续","留在写作页","退出后重开","切另一本再切回"])test(mode+"，再写丁删两字",async()=>{
 const d=initial();d.books.push(book(2));let a=await launch(storageFor(d));await a.type(draft,"甲乙丙");await saved(a);
 if(mode==="书架再继续写作"||mode==="书架搜索原书"){
   await a.press("书架");await a.waitFor("继续写作");if(mode==="书架再继续写作")await a.press("继续写作");else{await a.keyboard.press("mod+k");await a.type("id:globalQuery","作品 1");await a.waitFor("id:searchActive-1");await a.keyboard.press("enter")}
 }else if(mode==="全局搜索回首页再继续"){
   await a.keyboard.press("mod+k");await a.waitFor("id:searchActive-首页");await a.keyboard.press("enter");await a.waitFor("继续写作");await a.press("继续写作")
 }else if(mode==="退出后重开"){await a.window("main").pressClose();expect(a.windowIds().length).toBe(0);a=await launch(a.storage())}
 else if(mode==="切另一本再切回"){await a.press("书架");await a.press("作品 2");expect(a.value(draft)).toBe("");await a.press("书架");await a.press("作品 1")}
 const n=mode==="留在写作页"?2:3;
 expect(a.value(draft)).toBe("甲乙丙");await a.type(draft,"丁");await a.keyboard.press("backspace");await a.keyboard.press("backspace");
 expect(a.value(draft)).toBe("甲乙");await saved(a);await a.press("工具");const before=netLine(a);expect(a.requests().length).toBe(0);
 const b=await launch(a.storage());expect(b.value(draft)).toBe("甲乙");await b.press("工具");const after=netLine(b);
 expect(before.join("~")).toBe(after.join("~"));expect(b.requests().length).toBe(0);console.log(mode,"期望净增",n,"累计",stats(rows(b)[0]),"抵扣",rows(b)[0].deductions,after);
 await checkNet(b,n,4)
});
test("书架返回后仅删除原有正文，入账不回退",async()=>{
 const a=await launch();await a.type(draft,"甲乙丙");await saved(a);await a.press("书架");await a.waitFor("继续写作");await a.press("继续写作");expect(a.value(draft)).toBe("甲乙丙");
 await a.clear(draft);const b=await cold(a);expect(b.value(draft)).toBe("");await b.press("工具");console.log("仅清空旧文",netLine(b));await checkNet(b,3,3)
});
