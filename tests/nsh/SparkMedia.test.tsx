import { expect, open, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { wave } from "../../src/core/wave";
import { mediaURL, notePacket } from "../../src/core/sparkMedia";
const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const image = new Uint8Array([...atob(pixel)].map(c=>c.charCodeAt(0)));
const raw = JSON.stringify(initial());
async function page(storage:Record<string,string>={"library.v1":raw,"library.v1.backup":raw}) {
  const a=await open("../../App.tsx",{width:520,height:800,platform:"macos",storage,network:{}});
  await a.waitFor("已保存");
  await a.press("灵感素材");
  return a;
}
test("图片和语音与正文分开保存，错误重试、重开和废稿可恢复",async()=>{
  const a=await page();
  await a.type("id:spark","一阵细雨");
  a.onPick(()=>[{name:"fake.png",data:new Uint8Array(8)}]);
  await a.press("添加图片");
  await a.waitFor("请选 PNG、JPEG 或 WebP，原稿保留");
  expect(a.value("id:spark")).toBe("一阵细雨");
  a.onPick(()=>[{name:"pixel.png",data:image}]);
  await a.press("添加图片");
  await a.waitFor("移除附件");
  await a.press("保存灵感");
  await a.waitFor("查看图片");
  a.onPick(()=>[{name:"note.wav",data:wave(.1,t=>.1*Math.sin(440*t))}]);
  await a.press("添加语音");
  await a.waitFor("试听");
  await a.press("保存灵感");
  await a.waitFor("播放语音");
  await a.wait(480);
  const saved=a.storage(), cards=decode(saved["library.v1"]).books[0].cards;
  expect(cards.map(c=>c.sparkMedia?.type)).toEqual(["图片","语音"]);
  expect(saved["library.v1"].includes(pixel)).toBe(false);
  const b=await page(saved);
  await b.press("查看图片");
  await b.waitFor("收起图片");
  await b.press("id:inspirationCard0 >> 移至废稿");
  await b.press("查看废稿");
  await b.press("恢复卡片");
  await b.press("返回在用");
  await b.waitFor("播放语音");
  expect(a.requests().length+b.requests().length).toBe(0);
});
test("灵感包只载入草稿，保存后去重，错误不污染其他书稿",async()=>{
  const a=await page();
  await a.press("跨端分享");
  a.onPick(()=>[{name:"bad.inknote",data:image}]);
  await a.press("导入灵感包");
  await a.waitFor("灵感包损坏或不兼容，原稿保留");
  const data=new TextEncoder().encode(notePacket("燕子","data:image/png;base64,"+pixel));
  for(let i=0;i<2;i++){
    a.onPick(()=>[{name:"mobile.inknote",data}]);
    await a.press("导入灵感包");
    await a.waitFor("移除附件");
    expect(a.value("id:spark")).toBe("燕子");
    expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(i);
    await a.press("保存灵感");
    await a.waitFor(i?"已存在相同灵感，未重复保存":"查看图片");
    await a.wait(450);
  }
  expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(1);
  expect(a.requests().length).toBe(0);
});

import { createSession } from "../../src/state/session";
import { createInspirationPanel } from "../../src/state/inspirationPanel";
import { sparkTransfer } from "../../src/state/sparkTransfer";
import { book } from "../../src/core/library";
import { newInspiration } from "../../src/core/inspiration";
import type { Desktop } from "../../src/persistence/ports";
test("切书失效旧编辑、删除和分享，授权的单条不携带书名、其他灵感或正文",async()=>{
  const lib=initial(), first=lib.books[0], second={...book(2),localBookId:2};
  first.name="甲书";
  first.chapters[0].body="甲书正文";
  first.cards.push(newInspiration("不外发"),newInspiration("单条样例"));
  lib.books.push(second);
  lib.inspirations.push(newInspiration("全库共享"));
  const files=new Map<string,string>();
  const port: Pick<Desktop,"dataDir"|"atomic"|"readText"|"reveal"|"fingerprint"> = {
    dataDir:"/demo",
    atomic:async(file,raw)=>{
      if(typeof raw!=="string")throw Error("预期导出单条文本包");
      files.set(file,raw);
    },
    readText:async(file)=>files.get(file)!,
    reveal:async()=>{},
    fingerprint:(v)=>v,
  };
  const disk=port as Desktop;
  const session=createSession(disk);
  session.data.set(lib); session.ready.set(true);
  const panel=createInspirationPanel(session,{} as never,{} as never,async()=>{throw Error()},()=> "");
  const transfer=sparkTransfer(disk,session,()=>{});
  const chosen=first.cards[1];
  await transfer.review(chosen).confirm("file");
  expect(files.size).toBe(1);
  expect([...files.values()][0]).toBe(notePacket("单条样例"));
  panel.change(chosen,"旧编辑");
  session.data.set({...lib,index:1});
  panel.flush();
  panel.change(chosen,"越权修改");
  panel.askRemove(chosen); panel.remove();
  await transfer.review(chosen).confirm("file");
  expect(files.size).toBe(1);
  expect(panel.rows().map(c=>c.content)).toEqual(["全库共享"]);
  expect(chosen.content).toBe("单条样例");
  expect(chosen.removed).toBe(false);
});

test("macOS 无语音桥时提示完整版入口，试听和重开都不传音频地址", async () => {
  const a = await page();
  const text = "保留这条灵感";
  const bytes = wave(.1, t => .1 * Math.sin(440 * t));
  const tip = "当前 macOS 开发入口未加载语音播放桥。请先保存草稿，再从 mac-target.mjs 生成的目录启动完整版。";
  await a.type("id:spark", text);
  a.onPick(() => [{ name: "note.wav", data: bytes }]);
  await a.press("添加语音");
  await a.waitFor("试听");
  const before = a.audio().length;
  await a.press("试听");
  await a.waitFor(tip);
  expect(a.audio().length).toBe(before);
  expect(a.value("id:spark")).toBe(text);
  expect(a.shows("试听")).toBe(true);
  expect(decode(a.storage()["library.v1"]).books[0].cards.length).toBe(0);
  await a.press("保存灵感");
  await a.waitFor("播放语音");
  await a.wait(620);
  const saved = a.storage();
  const cards = decode(saved["library.v1"]).books[0].cards;
  expect(cards.length).toBe(1);
  const key = "spark." + cards[0].sparkMedia!.id;
  expect(saved[key] === mediaURL("语音", bytes)).toBe(true);
  const b = await page(saved);
  const afterRestart = b.audio().length;
  await b.press("播放语音");
  await b.waitFor(tip);
  expect(b.audio().length).toBe(afterRestart);
  expect(b.storage()[key] === saved[key]).toBe(true);
  expect(b.shows("播放语音")).toBe(true);
});
