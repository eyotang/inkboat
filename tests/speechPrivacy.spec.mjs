import test from "node:test";
import assert from "node:assert/strict";
import { monoPcm } from "../src/core/wave.ts";
import { memoryPlayer } from "../src/core/speechPlayer.ts";
import { awaitOutput, outputLocked } from "../src/core/sparkAudio.ts";
import { legacyCopies } from "../src/platform/speechFiles.ts";
import { mkdtemp, writeFile, utimes, link, lstat, readdir, readFile, rename, symlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";

const mp3 = Uint8Array.of(255, 251, 144, 100, ...new Uint8Array(413));
const wav = monoPcm(320, 16000);
wav[44] = 123;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const blocked = () => { throw Error("wrong route"); };

for (const [format, bytes] of [["mp3", mp3], ["wav", wav], ["wav", monoPcm(104960,16000)]]) {
  test("无文件单路 " + bytes.length + " B，停止、结束、失败和迟返", async () => {
    for (const action of ["end", "error", "stop", "throw"]) {
      let plays = 0, releases = 0, calls = 0, progress = 0;
      const events = {};
      const p = memoryPlayer({format, bytes}, 1, 1, () => progress++, uri => {
        calls++;
        assert.equal(uri.split(",")[0], "data:audio/" + (format === "mp3" ? "mpeg" : "wav") + ";base64");
        assert.equal(sha(Buffer.from(uri.split(",")[1], "base64")), sha(bytes));
        return {
          play: async () => { plays++; },
          on: (event, callback) => { events[event] = callback; },
          dispose() {
            releases++;
            events.end();
            if (action === "throw") throw Error("private /file/name");
          },
        };
      });
      assert.equal(p.released(), false);
      events.progress({currentTime: 0.1});
      if (["end", "error"].includes(action)) events[action]();
      p.stop(); p.stop(); events.error(); events.end(); events.progress({currentTime: 1});
      assert.equal(await p.done, action === "end");
      assert.equal(await awaitOutput(p), action === "throw" ? outputLocked : "");
      assert.deepEqual([calls,plays,releases,progress],[1,1,1,1]);
      assert.deepEqual(p.receipt(), {
        playback: action==="error"?"failed":action==="end"?"ended":"stopped",
        player: action==="throw"?"unconfirmed":"disposed",
        device:"not-observed",copy:"not-created",
      });
      console.log(bytes.length, sha(bytes), action, p.receipt());
    }
  });
}
test("原生内存桥传递原字节，等待销毁，超时后旧回执不解锁", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  for (const code of [-1,-2,-3,-5,0]) {
    let status=0, starts=0, revokes=0, polls=0;
    const p=memoryPlayer({format:"wav",bytes:wav},1.25,0.8,()=>{},blocked,{
      begin(data,rate,gain){
        assert.equal(data,wav);assert.deepEqual([rate,gain],[1250,800]);starts++;return 19;
      },
      poll(id,stop){
        assert.equal(id,19);polls++;if(stop)revokes++;
        return status;
      },
    });
    assert.equal(p.released(),false);
    if(code!==-1 && code!==-3) {p.stop();p.stop();}
    status=code;
    const barrier=awaitOutput(p);
    t.mock.timers.tick(2399);
    if(!code)assert.equal(p.receipt().player,"pending");
    t.mock.timers.tick(1);
    assert.equal(await barrier,code===-5 || code===0 ? outputLocked : "");
    assert.equal(await p.done,code===-1);
    const seen=polls;
    status=-1;
    t.mock.timers.tick(3000);p.stop();
    // A timeout leaves a single observer. It consumes the late terminal once,
    // but an old-style end code carries no proof of complete release.
    assert.equal(polls,seen + (code===0 ? 1 : 0));
    assert.equal(await p.confirmedRelease,false);
    const consumed=polls;
    t.mock.timers.tick(3000);
    assert.equal(polls,consumed);
    assert.equal(starts,1);
    assert.equal(revokes>0,code!==-1 && code!==-3);
    assert.equal(p.receipt().copy,"not-created");
    assert.equal(p.released(),code!==0&&code!==-5);
    console.log(code, starts, polls, p.receipt());
  }
});
test("迟返只接受同次严格释放，明确错误和缺失的诊断不得解除保护", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  for (const [status, failure, expected] of [
    [-9, 0, true], [-10, 0, true], [-10, 14, false],
    [-9, undefined, false], [-5, 0, false], [-2, 0, false],
  ]) {
    let terminal = 0, consumed = 0;
    const p = memoryPlayer({format:"wav", bytes:wav}, 1, 1, () => {}, blocked, {
      begin: () => 23,
      poll(id, stop) {
        assert.equal(id, 23);
        if (terminal) { assert.ok(stop); consumed++; }
        return terminal;
      },
      failure(id) { assert.equal(id, 23); return failure; },
    });
    p.stop();
    const barrier = awaitOutput(p);
    t.mock.timers.tick(2400);
    assert.equal(await barrier, outputLocked);
    assert.equal(await p.done, false);
    terminal = status;
    t.mock.timers.tick(100);
    assert.equal(await p.confirmedRelease, expected);
    p.stop();
    t.mock.timers.tick(3000);
    assert.equal(consumed, 1);
    assert.equal(p.receipt().player, "unconfirmed");
  }
});

test("内容检查后同名替换，硬链接、其他会话标记和原附件均保持", async () => {
  const dir=await mkdtemp(join(tmpdir(),"private-clips-"));
  const file=join(dir,"speech-"+crypto.randomUUID()+".mp3");
  const attachment=join(dir,"spark-"+sha(mp3)+".bin"), lease=file+".live";
  const old=new Date(Date.now()-3*86400000);
  await writeFile(attachment,mp3);
  await writeFile(file,mp3);await utimes(file,old,old);
  await writeFile(lease,"inkboat-speech-v1");await utimes(lease,old,old);
  await link(file,file+".alias");
  const original=await lstat(file,{bigint:true});
  const ref=await lstat(attachment,{bigint:true});
  if(process.platform!=="win32") await symlink(attachment,join(dir,"speech-"+crypto.randomUUID()+".mp3"));
  assert.equal(await legacyCopies(dir),true);
  await rename(file,file+".previous");
  await writeFile(file,mp3,{flag:"wx"});
  const next=await lstat(file,{bigint:true});
  assert.notEqual(next.ino,original.ino);
  const before=await readdir(dir);
  await legacyCopies(dir,Date.now()+4*86400000);
  assert.deepEqual(await readdir(dir),before);
  assert.equal((await lstat(attachment,{bigint:true})).ino,ref.ino);
  assert.equal((await lstat(file,{bigint:true})).ino,next.ino);
  assert.equal((await lstat(file+".previous",{bigint:true})).nlink,2n);
  for(const path of [attachment,file,file+".previous",file+".alias"])
    assert.equal(sha(await readFile(path)),sha(mp3));
  assert.equal(await readFile(lease,"utf8"),"inkboat-speech-v1");
});

test("播放器收尾期间可先读出当前令牌的输出故障，超时不解除门禁", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  for (const code of [12,13]) {
    let failure=0;
    const p=memoryPlayer({format:"wav",bytes:wav},1,1,()=>{},blocked,{
      begin:()=>17, poll:()=>22,
      failure(token) { assert.equal(token,17);return failure; },
    });
    assert.equal(p.failure(),0);
    failure=code;
    assert.equal(p.failure(),code);
    assert.equal(p.released(),false);
    p.stop();
    failure=0;
    t.mock.timers.tick(2400);
    assert.equal(await p.done,false);
    assert.equal(p.failure(),code);
    assert.equal(await awaitOutput(p),outputLocked);
  }
});
