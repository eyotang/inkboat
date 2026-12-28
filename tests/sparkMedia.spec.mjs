import test from "node:test";
import assert from "node:assert/strict";
import { mediaURL, notePacket, readPacket, parseMedia } from "../src/core/sparkMedia.ts";
import { wave } from "../src/core/wave.ts";
import { pocketNote } from "../src/core/pocketNote.ts";
import { sparkStore } from "../src/persistence/sparkMedia.ts";
import { createHash } from "node:crypto";
test("单条交换协议回读 PCM，拒绝伪造媒体、超限与远程 URL",()=>{
  const bytes=wave(.2,t=>Math.sin(880*t)*.1);
  const media=mediaURL("语音",bytes);
  assert.deepEqual(readPacket(notePacket("合成音",media)).media.bytes,bytes);
  for(const value of ["file:///home/x","https://x","data:image/svg+xml;base64,AAAA","data:audio/wav;base64,YQ=="])
    assert.throws(()=>parseMedia(value));
  assert.throws(()=>mediaURL("图片",new Uint8Array(4194305)));
  assert.throws(()=>notePacket("a".repeat(501)));
  assert.throws(()=>readPacket('{"content":"x"}'));
  assert.doesNotThrow(()=>new Function(pocketNote.split("<script>")[1].split("</script>")[0]));
  assert.ok(pocketNote.includes("default-src 'none'"));
});
test("媒体写入后验证完整性，数据损坏拒绝读取，重导恢复",async()=>{
  const map=new Map(), bytes=wave(.1,()=>0);
  const disk={dataDir:"/demo",fingerprintBytes:b=>createHash("sha256").update(b).digest("hex"),
    atomic:async(p,b)=>map.set(p,b),readBytes:async p=>map.get(p)};
  const store=sparkStore(disk), m=await store.put("语音",bytes);
  map.clear();
  await assert.rejects(()=>store.read(m));
  await store.put("语音",bytes);
  assert.deepEqual(await store.read(m),bytes);
});
