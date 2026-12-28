import {open,test,expect} from "nsh/test";
import {decode} from "../../src/core/library";
async function pick(size:number){
 const a=await open("./PdfBudgetFixture.tsx",{network:{},platform:"linux",width:756,height:780});
 await a.waitFor("尚未写入");await a.press("竞品拆书");
 const data=new Uint8Array(size);data.set(new TextEncoder().encode("%PDF-1.4"));
 a.onPick(()=>[{name:"桥.pdf",data}]);await a.press("选择文件");return a;
}
test("large input, small extracted text",async()=>{
 const a=await pick(8388609);await a.waitFor("项目已创建");await a.wait(600);
 const s=a.storage();expect(s["library.v1"]).toBe(s["library.v1.backup"]);
 for(const storage of [s,{"library.v1.backup":s["library.v1.backup"]}]){
  const b=await open("../../App.tsx",{platform:"linux",network:{},storage});await b.wait(800);
  const book=decode(b.storage()["library.v1"]).books.find(x=>x.studySource)!;
  console.log(book.chapters.map(c=>[c.title,c.body]));
  expect(book.chapters.map(c=>c.body)).toEqual(["海风","灯塔"]);
 }
},20000)
test("correcting over quota keeps draft and does not create a book",async()=>{
 const a=await pick(20);await a.waitFor("校对识别文字");
 await a.type("id:ocrDraft","b");await a.press("确认导入正文");await a.wait(250);
 console.log(a.texts().filter(t=>t.includes("8388")));
 expect(a.texts().join("").includes("8388609")).toBe(true);
 expect(a.value("id:ocrDraft")).toBe("ab");
 expect(decode(a.storage()["library.v1"]).books.some(x=>x.studySource)).toBe(false);
 expect(a.requests().length).toBe(0)
},20000)
