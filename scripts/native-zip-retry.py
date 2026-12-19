"""Exercise pending cleanup and guard a newer revision during manual retries."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("for phase in range(3):")[0]
exec(compile(setup,"native-zip-setup","exec"))
trigger='status.set(raw == null ? "尚未写入" : "已保存");'
for phase in ("single","overlap","reboot"):
    code=src.replace('  const key =','  let injectNew=false;let paused=false;\n  const key =')
    code=code.replace('await saveCopy(raw, applied);','throw Error("simulated copy failure");')
    code=code.replace('data.set(next);','''console.log("PAUSE",status(),zipMessage(),await Storage.getItem(zipJournal));
      await restoreZip(true);
      await new Promise(resolve=>setTimeout(resolve,350));
      console.log("STILL",status(),zipMessage());
      data.set(next);''',1)
    code=code.replace('await atomic(backupPath, raw);','''if(paused){
        console.log("LATER",await Storage.getItem(zipJournal));
        paused=false;
      }
      await atomic(backupPath, raw);
      if(injectNew){
        injectNew=false;
        paused=true;
        edit(()=>write(c(),"新修订"));
      }''')
    probe="""
    setTimeout(async()=>{
      const phase="PHASE";
      if(phase!=="reboot"){
        await stageZip();await restoreZip(true);await restoreZip(true);
        console.log("FAILED COPY",status(),await Storage.getItem(zipJournal));
        injectNew=phase==="overlap";
        edit(()=>{});
        await primary;await pending;await primary;await pending;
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
        assert "FAILED COPY 已保存 · 副本写入失败 1" in log and "DRAINED null" in log
    if phase=="overlap":assert "LATER 1" in log
    assert "END "+phase+" 已保存 null "+("海风" if phase=="single" else "新修订")+" true" in log
    assert next(d.glob("Library/**/inkboat-library.json")).read_bytes()==next(d.glob("Library/**/inkboat-recovery.json")).read_bytes()
print("PASS pending cleared after correct revision, no duplicate commit, reboot exact")
