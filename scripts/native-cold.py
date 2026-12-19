"""Independent macOS boots. --baseline on a0760fa reproduces an outdated copy."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-zip.py").read_text().split("for phase in range(3):")[0]
exec(compile(setup,"native-zip-setup","exec"))
baseline="--baseline" in sys.argv
phases=["seed","fault","cold"] if baseline else ["seed","fault","fail","fail","cold","fault","retry","fault","edit","check","conflict","resolve","reopen"]
for phase in phases:
    if phase=="conflict":
        path=next(d.glob("Library/**/inkboat-recovery.json"))
        path.write_bytes(path.read_bytes().replace("丙".encode(),"丁".encode()))
    code=src.replace("/* SETUP */",'''
    const phase="PHASE",start=Date.now();
    let armed=phase==="fail"||phase==="retry";
    disk.atomic=async(path,raw)=>{
      if(path===backupPath){
        console.log("COPY",Date.now()-start,status(),ready());
        if(phase==="edit"&&!ready()){
          app.manuscript.input("锁定期间");
          await new Promise(r=>setTimeout(r,330));
          console.log("LOCK",ready(),status(),c().body);
        }
        if(armed){
          for(let i=0;phase==="fault"&&i<200&&ready();i++)await new Promise(r=>setTimeout(r,10));
          throw Error("copy");
        }
      }
      return desktop.atomic(path,raw);
    };
    disk.storage.setItem=async(k,v)=>{
      if(phase==="fault"&&armed&&k==="library.v1"&&status()==="正在提交恢复"){console.log("POINTER FAILED");throw Error("pointer")}
      return desktop.storage.setItem(k,v);
    };
    '''.replace("PHASE",phase))
    probe="""
    const wait=()=>new Promise(r=>setTimeout(r,450));
    const state=async(tag)=>{
      const a=await readFile(mainPath),b=await readFile(backupPath);
      const body=r=>decode(r).books[0].chapters[0].body;
      console.log(tag,phase,status(),ready(),c().body,body(a),body(b),JSON.stringify(data())===a,a===b);
    };
    if(phase==="seed")app.manuscript.input("甲");
    if(phase==="fault"){
      await stageZip();await restoreZip(true);
      armed=true;
      app.manuscript.input(c().body==="乙"?"甲":"乙");
      await restoreZip(true);
    }
    if(phase==="retry"){await state("BEFORE");armed=false;edit(()=>{});}
    if(phase==="edit")app.manuscript.input("丙");
    if(phase==="conflict")app.manuscript.input("禁止覆盖");
    if(phase==="resolve")await app.session.resolve("backup");
    await repo.drain();await wait();await state("END");Application.quit();
    """
    (d/"App.tsx").write_text(code.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=22)
    log=result.stdout+result.stderr
    print(log,flush=True)
    main=next(d.glob("Library/**/inkboat-library.json")).read_bytes()
    copy=next(d.glob("Library/**/inkboat-recovery.json")).read_bytes()
    print("SHA",phase,sha(main),sha(copy),flush=True)
    if phase=="fault":
        assert "POINTER FAILED" in log and "副本写入失败" in log and main!=copy
    elif phase=="cold" and baseline:
        assert "END cold 已保存 true 乙 乙 甲 true false" in log
    elif phase=="fail":
        assert "副本写入失败 true 乙 乙 甲 true false" in log
    elif phase=="conflict":
        assert "禁止写入" in log and "丙 丁" in log and main!=copy
    else:
        assert main==copy and "true true" in log and "已保存 true" in log
        if phase in ("resolve","reopen"):
            assert "丁 丁 丁" in log
            assert any("丙".encode() in p.read_bytes() for p in d.glob("Library/**/before-restore-*.json"))
        if phase=="edit":assert "LOCK false" in log and "丙 丙 丙" in log
        if phase=="retry":assert "BEFORE retry 主文件已写入，副本写入失败" in log
print("REPRODUCED" if baseline else "PASS")
