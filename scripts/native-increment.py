"""Isolated incremental files and deliberately corrupted synthetic block."""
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
    const inc=app.incremental,phase=PHASE
    if(!phase){
      edit(()=>{b().chapters.push(chapter(2));write(c(),"合成一")})
      await inc.save();console.log("FIRST",inc.message())
      edit(()=>write(c(),"合成二"))
      await inc.save();console.log("NEXT",inc.message())
      await inc.save();console.log("SAME",inc.message())
    }else{
      inc.number.set("1")
      await inc.read()
      console.log("READ",inc.message(),decode(buffer()).books[0].chapters[0].body)
      append()
      console.log("RESTORE",data().books.length,c().body)
      const key=disk.fingerprint(JSON.stringify(c()))
      await disk.atomic(app.backups.folders.path()+"/inkboat-part-"+key+".json","broken")
      await inc.read()
      console.log("CORRUPT",inc.message(),buffer()==="",data().books.length)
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
    checks=[["FIRST 增量备份 1 · 新写 2 / 2","NEXT 增量备份 2 · 新写 1 / 2","SAME 增量备份 3 · 新写 0 / 2"],["READ 增量已校验","RESTORE 2 合成一","CORRUPT 编号无效、目录变化或增量损坏，未导入 true 2"]]
    for check in checks[phase]:assert check in log,check
print("PASS")
