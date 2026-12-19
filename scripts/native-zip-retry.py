"""Exercise pending cleanup and guard a newer revision during manual retries."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("for phase in range(3):")[0]
exec(compile(setup,"native-zip-setup","exec"))
trigger='/* PROBE */'
for phase in ("single","overlap","reboot"):
    code=src.replace('/* SETUP */','''
    let injectNew=false,paused=false,failCopy=true,once=true;
    disk.atomic=async(path,raw)=>{
      if(path===backupPath&&failCopy){failCopy=false;throw Error();}
      if(path===backupPath&&paused){console.log("LATER",await Storage.getItem(zipJournal));paused=false;}
      await desktop.atomic(path,raw);
      if(path===mainPath&&once&&status()==="正在提交恢复"&&raw.includes("海风")){
        once=false;
        console.log("PAUSE",status(),zipMessage(),await Storage.getItem(zipJournal));
        await restoreZip(true);
        await new Promise(resolve=>setTimeout(resolve,350));
        console.log("STILL",status(),zipMessage());
      }
      if(path===backupPath&&injectNew){injectNew=false;paused=true;edit(()=>write(c(),"新修订"));}
    };''')
    probe="""
    setTimeout(async()=>{
      const phase="PHASE";
      if(phase!=="reboot"){
        await stageZip();await restoreZip(true);await restoreZip(true);
        console.log("FAILED COPY",status(),await Storage.getItem(zipJournal));
        injectNew=phase==="overlap";
        edit(()=>{});
        await repo.drain();await repo.drain();
        console.log("DRAINED",await Storage.getItem(zipJournal));
        await new Promise(resolve=>setTimeout(resolve,450));
      }
      console.log("END",phase,status(),await Storage.getItem(zipJournal),c().body,JSON.stringify(data())===await readCopy());
      Application.quit();
    },150);
    """.replace("PHASE",phase)
    (d/"App.tsx").write_text(code.replace(trigger,trigger+probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    p=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    log=p.stdout+p.stderr
    print(log,flush=True)
    if phase!="reboot":
        assert log.count("PAUSE 正在提交恢复")==1 and "STILL 正在提交恢复" in log
        assert "FAILED COPY 主文件已写入，副本写入失败 1" in log and "DRAINED null" in log
    if phase=="overlap":assert "LATER 1" in log
    assert "END "+phase+" 已保存 null "+("海风" if phase=="single" else "新修订")+" true" in log
    assert next(d.glob("Library/**/inkboat-library.json")).read_bytes()==next(d.glob("Library/**/inkboat-recovery.json")).read_bytes()
print("PASS pending cleared after correct revision, no duplicate commit, reboot exact")
