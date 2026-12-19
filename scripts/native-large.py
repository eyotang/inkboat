"""Run instrumented macOS host against synthetic data in an isolated HOME."""
import pathlib, tempfile, shutil, os, subprocess, time, json, signal
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="large-",dir=root/".tools"))
print(d,flush=True)
for f in ("library.ts","tools.ts","calendar.ts","legacy.ts","online.ts","workflow.ts","archive.ts"):
    shutil.copy(root/f,d)
shutil.copytree(root/"assets",d/"assets");shutil.copytree(root/"vendor",d/"vendor")
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.synthetic"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
(d/"nsh.json").write_text(json.dumps(config))
src='import {Application} from "nsh/desktop";\n'+(root/"App.tsx").read_text()
src=src.replace("await atomic(mainPath, raw);","if(failOnce){failOnce=false;throw Error()} await atomic(mainPath, raw);")
src=src.replace('  const key =','  let failOnce=false;\n  const key =')
import socket,hashlib
for phase in range(8):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    test='''
    const phase=PHASE;
    const expected=Array.from({length:210},(_,i)=>({...chapter(i),body:"稿".repeat(10000)}));
    if(phase===0){
      b().chapters=expected;
      failOnce=true;
      edit(()=>{b().chapters.splice(1,0,chapter(211));b().index=1;write(c(),"尾");});
      setTimeout(()=>{console.log("FAULT",status());if(status().includes("失败"))edit(()=>{});},300);
    } else {
      expected.splice(1,0,{...chapter(211),body:"尾"});
      if(phase>=4)expected[0].body+="恢复续写甲";
      if(phase>=5)expected[0].body+="强退续写乙";
      if(expected.length!==b().chapters.length || expected.some((x,i)=>x.body!==b().chapters[i].body))throw Error("mismatch");
      console.log("FULL MATCH",phase,expected.reduce((n,x)=>n+x.body.length,0));
      if(phase===3){
        console.log("RECOVERY",status());
        const good=await readCopy();
        console.log("REPAIR MATCH",good===await readFile(mainPath,"utf8"));
        failOnce=true;
        edit(()=>write(b().chapters[0],b().chapters[0].body+"恢复续写甲"));
        setTimeout(async()=>{
          console.log("RETRY",status(),"BACKUP MATCH",good===await readCopy());
          if(status().includes("失败"))edit(()=>{});
        },350);
      }
      if(phase===4)edit(()=>write(b().chapters[0],b().chapters[0].body+"强退续写乙"));
      if(phase===1)edit(()=>{b().notes="force";});
      if(phase===2 && b().notes!=="force")throw Error("stale");
    }
    setTimeout(async()=>{
      console.log("END",phase,status(),(await readCopy())?.length);
      if(phase!==1 && phase!==4)Application.quit();
    },1600);
'''.replace("PHASE",str(phase))
    s=src.replace('      status.set("已恢复备份");','      status.set("已恢复备份");\n'+test)
    s=s.replace('status.set(raw == null ? "尚未写入" : "已保存");','status.set(raw == null ? "尚未写入" : "已保存");\n'+test)
    if phase==6:
        s=s.replace('await writeFile(path + ".tmp", raw);','''if(path===mainPath){
          await writeFile(path+".tmp",raw.slice(0,Math.floor(raw.length/2)));
          console.log("PARTIAL TEMP WRITTEN");
          await new Promise(()=>{});
        }
        await writeFile(path + ".tmp", raw);''')
        s=s.replace('if(phase!==1 && phase!==4)Application.quit();','if(phase!==6)Application.quit();')
        s=s.replace('if(phase===4)edit', 'if(phase===6)edit(()=>write(b().chapters[0],b().chapters[0].body+"未完成写入"));if(phase===4)edit')
    (d/"App.tsx").write_text(s)
    log=d/f"{phase}.log"
    with log.open("w") as out:
        p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},stdout=out,stderr=out,start_new_session=True)
        try:
            for i in range(160):
                if p.poll()!=None or "END " in log.read_text():break
                time.sleep(.1)
            if phase in (1,4,6):
                child=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
                assert len(child)==1 and os.getpgid(int(child[0]))==p.pid and (("PARTIAL TEMP WRITTEN" if phase==6 else f"END {phase} 已保存") in log.read_text())
                os.kill(int(child[0]),signal.SIGKILL)
            p.wait(timeout=4)
        finally:
            if p.poll()==None:os.killpg(p.pid,signal.SIGTERM)
    print(log.read_text(),flush=True)
    assert "END " in log.read_text()
    if phase==0:assert "FAULT 保存失败" in log.read_text()
    main=next(d.glob("Library/**/inkboat-library.json")).read_bytes()
    backup=next(d.glob("Library/**/inkboat-recovery.json")).read_bytes()
    if phase==6:
        partial=next(d.glob("Library/**/inkboat-library.json.tmp")).read_bytes()
        assert 0<len(partial)<len(main)
        print("INTERRUPTED TEMP BYTES",len(partial),flush=True)
    assert main==backup
    expected=["稿"*10000]*210
    expected.insert(1,"尾")
    if phase>=3:expected[0]+="恢复续写甲"
    if phase>=4:expected[0]+="强退续写乙"
    assert [c["body"] for c in json.loads(main)["books"][0]["chapters"]]==expected
    print("MAIN AND BACKUP MATCH",len(main),hashlib.sha256(main).hexdigest(),flush=True)
    if phase==3:assert "REPAIR MATCH true" in log.read_text() and "BACKUP MATCH true" in log.read_text() and "RETRY 保存失败" in log.read_text()
    if phase==2:next(d.glob("Library/**/inkboat-library.json")).write_text("broken")
    if phase==3:assert "已恢复备份" in log.read_text()
