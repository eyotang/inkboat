"""Local installed font copied to isolated fixture. No font data in evidence."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("def raw(v)")[0]
exec(compile(setup,"font-setup","exec"))
shutil.copytree(root/"src",d/"src")
mod=d/"src/state/fonts.ts"
mod.write_text(mod.read_text().replace("} catch {", "} catch (e) { console.log(\"TEST FONT ERROR\",String(e));"))
fixture=d/"fixture"/"fixture.ttf"
fixture.parent.mkdir()
shutil.copy("/System/Library/Fonts/Supplemental/Georgia.ttf",fixture)
config["capabilities"]["fs"]["read"].append(str(fixture.parent))
(d/"nsh.json").write_text(json.dumps(config))
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
src=src.replace("/* SETUP */","disk.pick=async()=>({file:{arrayBuffer:async()=>await disk.readBytes("+json.dumps(str(fixture))+")}});")
for phase in range(4):
    probe='''
    const f=app.fonts
    while(f.busy())await new Promise(resolve=>setTimeout(resolve,25))
    const phase=PHASE
    if(phase===0)await f.choose()
    console.log("FONT",phase,f.family()||"fallback",f.message())
    if(phase===1){
      disk.pick=async()=>({file:{arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}})
      await f.choose()
      console.log("BAD",f.family(),f.message())
      const hash=await disk.storage.getItem("editor.local.font")
      if(hash)await disk.atomic(disk.dataDir+"/font-"+hash+".bin","broken")
    }
    if(phase===2)await f.reset()
    setTimeout(()=>Application.quit(),400)
    '''.replace("PHASE",str(phase))
    (d/"App.tsx").write_text(src.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    log=result.stdout+result.stderr
    print(log,flush=True)
    assert "FONT "+str(phase)+" "+("Georgia" if phase<2 else "fallback") in log
    if phase==1:assert "BAD Georgia 字体导入失败" in log
    if phase==2:assert "已回退系统字体" in log
    if phase==3:assert "已回退系统字体" not in log
print("PASS")
