"""Native directories with isolated synthetic data and interrupted slot rotation."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("def raw(v)")[0]
exec(compile(setup,"folder-setup","exec"))
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
src=src.replace("/* SETUP */",'''let fail=false
 disk.atomic=async(path,raw)=>{
 if(fail&&path.includes("inkboat-auto-"))throw Error()
 await desktop.atomic(path,raw)
 }''')
for phase in range(2):
    probe='''
    const q=app.backups,f=q.folders
    const phase=PHASE
    if(!phase){
      edit(()=>write(c(),"默认稿"))
      await q.archive(true)
      await f.select("海风")
      edit(()=>write(c(),"海风一"))
      await q.archive(true)
      fail=true
      edit(()=>write(c(),"海风二"))
      await q.archive(true)
      console.log("FAIL",backupStatus())
      fail=false
      await q.archive(true)
      await f.select("../不允许")
      console.log("NAME",prefs().archiveDir,f.status())
    }
    await f.list()
    console.log("FOLDER",phase,prefs().archiveDir,f.rows().map(x=>x.slot).sort().join(","))
    if(phase){
      for(const n of [1,2]){
        slotInput.set(String(n));await loadSlot()
        console.log("READ",n,decode(buffer()).books[0].chapters[0].body)
      }
      await f.select("")
      console.log("DEFAULT",f.rows().length)
      slotInput.set("1");await loadSlot();append()
      console.log("RESTORE",c().body)
    }
    await repo.drain()
    setTimeout(()=>Application.quit(),300)
    '''.replace("PHASE",str(phase))
    (d/"App.tsx").write_text(src.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    log=result.stdout+result.stderr
    print(log,flush=True)
    assert f"FOLDER {phase} 海风 1,2" in log
    checks=[["FAIL 文件备份失败","NAME 海风 目录名限"],["READ 1 海风一","READ 2 海风二","DEFAULT 1","RESTORE 默认稿"]]
    for check in checks[phase]:assert check in log,check
print("PASS")
