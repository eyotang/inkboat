import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
test("existing manuscript retains spaces in the reader and both storage keys",async()=>{
  const lib=initial();
  const lines=["甲","  乙","　丙","　　　丁  ","  ABC","　ABC"];
  const body=lines.join("\n");
  lib.books[0].chapters[0].body=body;
  const raw=JSON.stringify(lib);
  let storage:Record<string,string>={"library.v1":raw,"library.v1.backup":raw};
  for(const mode of ["existing","cold"]){
    const a=await open("../../App.tsx",{platform:"linux",network:{},width:1440,height:1050,storage});
    await a.waitFor("已保存");
    await a.press("id:quick-竞品拆书");
    await a.press("进入拆解工作台");
    await a.waitFor("id:studyPassage-1-0");
    for(const [i,line] of lines.entries()){
      const label=a.accessibility("id:studyPassage-"+(i+1)+"-0")?.label;
      console.log(mode,JSON.stringify([line,label,a.texts().includes(line)]));
      expect(a.texts().includes(line)).toBe(true);
    }
    await a.wait(550);
    storage=a.storage();
    for(const key of ["library.v1","library.v1.backup"])
      expect(JSON.parse(storage[key]).books[0].chapters[0].body).toBe(body);
    expect(a.requests().length).toBe(0);
  }
});
