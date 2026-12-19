"""Run instrumented macOS host against synthetic data in an isolated HOME."""
import pathlib, tempfile, shutil, os, subprocess, time, json, signal
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="large-",dir=root/".tools"))
print(d,flush=True)
for f in ("library.ts","tools.ts","calendar.ts","legacy.ts","online.ts","workflow.ts"):
    shutil.copy(root/f,d)
shutil.copytree(root/"assets",d/"assets")
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.synthetic"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
(d/"nsh.json").write_text(json.dumps(config))
src='import {Application} from "nsh/desktop";\n'+(root/"App.tsx").read_text()
src=src.replace("await atomic(mainPath, raw);","if(failOnce){failOnce=false;throw Error()} await atomic(mainPath, raw);")
src=src.replace('  const key =','  let failOnce=false;\n  const key =')
for phase in range(4):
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
      if(expected.length!==b().chapters.length || expected.some((x,i)=>x.body!==b().chapters[i].body))throw Error("mismatch");
      console.log("FULL MATCH",phase,2100001);
      if(phase===1)edit(()=>{b().notes="force";});
      if(phase===2 && b().notes!=="force")throw Error("stale");
    }
    setTimeout(async()=>{
      console.log("END",phase,status(),(await readCopy())?.length);
      if(phase!==1)Application.quit();
    },1600);
'''.replace("PHASE",str(phase))
    s=src.replace('      status.set("已恢复备份");','      status.set("已恢复备份");\n'+test)
    s=s.replace('status.set(raw == null ? "尚未写入" : "已保存");','status.set(raw == null ? "尚未写入" : "已保存");\n'+test)
    (d/"App.tsx").write_text(s)
    log=d/f"{phase}.log"
    with log.open("w") as out:
        p=subprocess.Popen([root/".tools/nsh/bin/nsh","run"],cwd=d,env={**os.environ,"HOME":str(d)},stdout=out,stderr=out,start_new_session=True)
        try:
            for i in range(160):
                if p.poll()!=None or "END " in log.read_text():break
                time.sleep(.1)
            if phase==1:
                child=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
                assert len(child)==1 and "END 1 已保存" in log.read_text()
                os.kill(int(child[0]),signal.SIGKILL)
            p.wait(timeout=4)
        finally:
            if p.poll()==None:os.killpg(p.pid,signal.SIGTERM)
    print(log.read_text(),flush=True)
    assert "END " in log.read_text()
    if phase==0:assert "FAULT 保存失败" in log.read_text()
    if phase==2:next(d.glob("Library/**/inkboat-library.json")).write_text("broken")
    if phase==3:assert "已恢复备份" in log.read_text()
