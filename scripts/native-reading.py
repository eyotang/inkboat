"""Synthesize only fixture phrases to AIFF via real macOS say, no device playback."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("def raw(v)")[0]
exec(compile(setup,"reading-setup","exec"))
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
speech=d/"src/platform/speech.ts"
out=d/"synth.aiff"
s=speech.read_text()
assert '"-v",' in s
speech.write_text(s.replace('"-v",','"-o",'+json.dumps(str(out))+',"-v",',1))
for phase in range(3):
    probe='''
    const r=app.reading
    const phase=PHASE
    enter();app.navigation.panel.set(true)
    if(phase===0){
      edit(()=>{c().body="你好，这是合成听书测试。"})
      const prefix=disk.dataDir+"/rank-"
      await disk.atomic(prefix+"1-0-1.json","aa")
      await disk.atomic(prefix+"1-0-2.json","bb")
      await disk.atomic(prefix+"1-0-9.json","protected")
      const cache=app.cache
      await cache.scan()
      console.log("SCAN",cache.status())
      cache.cancel()
      await cache.clear()
      console.log("CANCEL",(await disk.rankFiles()).length)
      await cache.scan()
      await disk.atomic(prefix+"1-0-2.json","changed")
      await cache.clear()
      await repo.drain()
      console.log("CACHE",cache.status(),(await disk.rankFiles()).length,await disk.readText(prefix+"1-0-2.json"),await disk.readText(prefix+"1-0-9.json"),(await disk.readText(mainPath))===(await disk.readText(backupPath)))
      r.voice("Tingting");r.rate(220)
      await r.play(false)
    }
    if(phase===1){
      const real=disk.speak
      const called=[]
      let finish
      disk.speak=(text)=>{called.push(text);return {done:called.length===1?Promise.resolve(true):new Promise(resolve=>finish=resolve),stop:()=>finish(false)}}
      edit(()=>{c().body="甲".repeat(120)+"合成第二段"})
      const pending=r.play(false)
      await new Promise(resolve=>setTimeout(resolve,50));r.pause();await pending
      console.log("PAUSE",c().listen,called.length)
    }
    if(phase===2){
      disk.speak=(text)=>{console.log("RESUME",text);return {done:Promise.resolve(false),stop:()=>{}}}
      await r.play(true)
      console.log("PROTECTED",c().listen,c().body.length)
    }
    await repo.drain();await new Promise(resolve=>setTimeout(resolve,500))
    console.log("SPEECH",phase,r.message(),data().preferences.rate,status())
    setTimeout(()=>Application.quit(),300)
    '''.replace("PHASE",str(phase))
    (d/"App.tsx").write_text(src.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    log=result.stdout+result.stderr
    print(log,flush=True)
    assert "220 已保存" in log
    if phase==0:
        assert "CANCEL 2" in log and "CACHE 清理 1 份，变化或失败 1 份 1 changed protected true" in log
        assert "本章朗读完毕" in log and out.stat().st_size>1000
        print(subprocess.check_output(["/usr/bin/afinfo",out],text=True))
    if phase==1:assert "PAUSE 120 2" in log
    if phase==2:assert "RESUME 合成第二段" in log and "PROTECTED 120 125" in log and "朗读失败" in log
print("PASS")
