"""Run in an isolated fixture, exercising the real NSH persistence path on macOS."""
from pathlib import Path
import os,signal
# Share the synthetic archive constructor, without launching the success scenario.
setup=Path(__file__).with_name("native-zip.py").read_text().split("for phase in range(3):")[0]
exec(compile(setup,"native-zip-setup","exec"))
with zipfile.ZipFile(d/"mismatch.zip","w",compression=zipfile.ZIP_DEFLATED) as z:
    for name,value in files.items():
        if name=="manifest.json":
            m=json.loads(value)
            m["counts"]["idb"]["reference"]=99
            value=raw(m)
        z.writestr(name,value)
mismatch=(d/"mismatch.zip").read_bytes()
trigger='/* PROBE */'
for phase in ("init","idb","snapshot","pointer","main","interrupt","verify","copy","retry","undo","final"):
    code=src
    if phase=="idb":code=code.replace(str(list(source)),str(list(mismatch)))
    code=code.replace('/* SETUP */','''
    const fault="FAULT";
    disk.storage.setItem=async(k,v)=>{
      if(fault==="pointer"&&k==="library.v1")throw Error();
      return desktop.storage.setItem(k,v);
    };
    disk.atomic=async(path,raw)=>{
      if((fault==="snapshot"&&path.includes("/before-restore-"))||
         (fault==="main"&&path===mainPath)||(fault==="copy"&&path===backupPath))throw Error();
      await desktop.atomic(path,raw);
      if(fault==="interrupt"&&path===mainPath){console.log("COMMIT INTERRUPT");await new Promise(()=>{});}
    };'''.replace("FAULT",phase))
    probe="""
    setTimeout(async()=>{
      const phase="PHASE";
      if(phase==="init"){
        edit(()=>{b().name="原书";write(c(),"原稿甲");});
        await repo.drain();
        await stageZip();await restoreZip(false);
      }else if(["verify","retry","undo"].includes(phase)){
        console.log("BOOT",phase,data().books.length,status());
        await stagePrevious();await restoreZip(true);await restoreZip(true);
      }else if(phase!=="final"){
        await stageZip();
        if(phase==="idb")await restoreZip(false);
        await restoreZip(true);await restoreZip(true);
        if(phase==="copy")await restoreZip(true);
      }
      console.log("RESULT",phase,data().books.length,JSON.stringify(data())===await readFile(mainPath,"utf8"),status(),zipMessage());
      setTimeout(()=>Application.quit(),150);
    },200);
    """.replace("PHASE",phase)
    if phase=="undo":probe=probe.replace("await stagePrevious();","await stageZip();")
    (d/"App.tsx").write_text(code.replace(trigger,trigger+probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    log=d/(phase+".log")
    with log.open("w") as out:
        p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},stdout=out,stderr=out,start_new_session=True)
        try:
            if phase=="interrupt":
                for i in range(150):
                    if "COMMIT INTERRUPT" in log.read_text():break
                    time.sleep(.1)
                assert "COMMIT INTERRUPT" in log.read_text()
                children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
                assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
                os.kill(int(children[0]),signal.SIGKILL)
            p.wait(timeout=15)
        finally:
            if p.poll()==None:os.killpg(p.pid,signal.SIGTERM)
    text=log.read_text()
    print(phase,text,flush=True)
    live=next(d.glob("Library/**/inkboat-library.json")).read_bytes()
    backup=next(d.glob("Library/**/inkboat-recovery.json")).read_bytes()
    if phase=="init":old=live
    if phase in ("interrupt","copy","undo","final"):
        assert len(json.loads(live)["books"])==1
        assert json.loads(live)["books"][0]["chapters"][0]["body"]=="海风"
    else:assert live==old
    if phase in ("interrupt","copy"):assert backup==old
    else:assert live==backup
    if phase!="interrupt":assert f'RESULT {phase} {len(json.loads(live)["books"])} true' in text
    if phase=="idb":assert "未恢复" in text
    if phase in ("pointer","snapshot","main"):assert "恢复未提交" in text
    if phase=="copy":assert "副本写入失败" in text and "作品已恢复" in text
    if phase in ("verify","retry"):assert f"BOOT {phase} 1 已保存" in text
    print("CHECK",phase,sha(live),sha(backup),flush=True)
print("PASS failure, restart, retry, old library restore, interrupt, backup repair and invalid IDB")
