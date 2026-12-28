import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";

for (const width of [500,756,1240]) for (const colorScheme of ["dark","light"] as const)
  test("source scroll stays out of reader "+width+colorScheme, async()=>{
    const lib=initial();
    lib.books[0].chapters[0].body="读稿\n".repeat(80);
    const raw=JSON.stringify(lib);
    const a=await open("../../App.tsx",{platform:"macos",network:{},width,height:780,colorScheme,
      storage:{"library.v1":raw,"library.v1.backup":raw}});
    await a.waitFor("已保存");
    await a.press("id:quick-竞品拆书");
    if (width < 1100) await a.scroll("id:paletteDetailScroll",1000);
    await a.press("进入拆解工作台");
    for (const id of ["id:studyTab0","id:studyTab1","id:studyMore"])
      expect(a.layout(id)?.clipped).toBe(false);
    for (const id of ["id:studyTab0","id:studyTab1"]) {
      for (let i=0;i<55&&!a.viewStyle(id)?.boxShadow;i++) await a.keyboard.press("tab");
      expect(!!a.viewStyle(id)?.boxShadow).toBe(true);
      expect(a.layout(id)?.clipped).toBe(false);
    }
    const view="id:studyParagraphs", line="id:studyPassage-9-0";
    await a.waitFor(view);
    const y=()=>a.layout(line)!.y-a.layout(view)!.y;
    const start=y();
    await a.scroll(view,240);
    const read=y();
    await a.setColorScheme(colorScheme==="dark"?"light":"dark");
    const theme=y();
    await a.press("拆书历史");
    await a.press("拆书工作台");
    console.log(width,colorScheme,start,read,theme,y());
    expect(read<start).toBe(true);
    expect(theme).toBe(read);
    expect(y()).toBe(read);
  },15000);
