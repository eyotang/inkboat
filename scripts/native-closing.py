"""Exercise the close decision in the real NSH host, synthetic data and injected file faults."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("def raw(v)")[0]
exec(compile(setup,"closing-setup","exec"))
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
src=src.replace("/* SETUP */",'''let fail="";
 disk.atomic=async (path,bytes)=>{
   if(path===fail)throw Error("fixture")
   if(path===backupPath)await new Promise(r=>setTimeout(r,130))
   return desktop.atomic(path,bytes)
 }''')
for phase in range(4):
    probe='''
    const close=app.closing
    const phase=PHASE
    if(phase===0){
      edit(()=>write(c(),"合成正文"))
      console.log("DECISION",await close.request(),c().history.length,await close.request(),c().history.length)
    }
    if(phase===1){
      fail=mainPath
      edit(()=>write(c(),"主写失败"))
      console.log("FAIL",await close.request(),close.warning(),close.canLeave())
      console.log("KEPT",JSON.parse(await disk.readText(mainPath)).books[0].chapters[0].body)
      close.cancel()
      fail=backupPath
      edit(()=>write(c(),"副本失败"))
      console.log("COPY",await close.request(),close.warning(),close.canLeave())
      console.log("KEPT COPY",JSON.parse(await disk.readText(backupPath)).books[0].chapters[0].body)
      fail=""
      edit(()=>write(c(),"已重试"))
      console.log("INVALIDATE",close.canLeave())
      console.log("RETRY",await close.request())
    }
    if(phase===3){
      const history=JSON.stringify(c().history)
      edit(()=>{write(c(),"生成中");c().workflowIncomplete=true})
      const closed=await close.request()
      const diskDraft=JSON.parse(await disk.readText(mainPath)).books[0].chapters[0]
      console.log("INCOMPLETE",closed,diskDraft.body,JSON.stringify(diskDraft.history)===history)
    }
    console.log("END",phase,c().body,c().history[0],(await disk.readText(mainPath))===(await disk.readText(backupPath)))
    setTimeout(()=>Application.quit(),350)
    '''.replace("PHASE",str(phase))
    (d/"App.tsx").write_text(src.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    log=result.stdout+result.stderr
    print(log,flush=True)
    checks=[
        ["DECISION true 1 true 1","END 0 合成正文 合成正文 true"],
        ["FAIL false 本次修改未保存","KEPT 合成正文","COPY false 主文件已写入，副本写入失败","KEPT COPY 合成正文","INVALIDATE false","RETRY true"],
        ["END 2 已重试 已重试 true"],
        ["INCOMPLETE true 生成中 true","END 3 生成中 已重试 true"],
    ]
    for check in checks[phase]:assert check in log,check
print("PASS")
