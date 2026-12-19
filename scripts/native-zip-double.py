"""Two concurrent faults in isolated macOS NSH. Run before/after with identical probes."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-zip.py").read_text().split("for phase in range(3):")[0]
exec(compile(setup,"native-zip-setup","exec"))
baseline="--baseline" in sys.argv
for phase in ("seed","discard","cold","retry","saved","secondary","restore","final"):
    code=src.replace('/* SETUP */','''
    const phase="PHASE",start=Date.now();
    const log=(...args)=>console.log(Date.now()-start,...args);
    let armed=false;
    disk.atomic=async(path,raw)=>{
      if(armed&&path===(phase==="secondary"?backupPath:mainPath)){
        log("WAIT",phase,status(),c().body);
        for(let i=0;i<200&&ready();i++)await new Promise(resolve=>setTimeout(resolve,10));
        log("FAIL WRITE",ready(),status());
        throw Error("in-flight");
      }
      await desktop.atomic(path,raw);
    };
    disk.storage.setItem=async(k,v)=>{
      if(armed&&k==="library.v1"&&(phase!=="secondary"||status()==="正在提交恢复")){
        log("FAIL POINTER",status());
        throw Error("pointer");
      }
      await desktop.storage.setItem(k,v);
    };'''.replace("PHASE",phase))
    probe="""
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    async function state(tag){
      const main=await readFile(mainPath),copy=await readCopy();
      log(tag,phase,status(),c().body,decode(main).books[0].chapters[0].body,
        decode(copy).books[0].chapters[0].body,main===copy,main===JSON.stringify(data()),zipMessage());
    }
    if(phase==="seed"){
      edit(()=>write(c(),"基线甲"));await repo.drain();await wait(350);
    }
    if(["discard","retry","secondary","restore"].includes(phase)){
      await stageZip();await restoreZip(true);
      if(phase!=="restore"){
        armed=true;
        edit(()=>write(c(),phase==="secondary"?"续写丙":"续写乙"));
      }
      await restoreZip(true);
      await wait(400);
      await state("AFTER");
      armed=false;
      if(phase==="retry"||phase==="secondary"){
        edit(()=>{});await repo.drain();await wait(350);
      }
    }
    await state("END");
    Application.quit();
    """
    (d/"App.tsx").write_text(code.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=18)
    log=result.stdout+result.stderr
    print(log,flush=True)
    if phase in ("discard","retry","secondary"):
        assert "FAIL WRITE false" in log and "恢复未提交" in log
        if phase=="secondary":
            assert "FAIL POINTER" in log
            status="已保存" if baseline else "主文件已写入，副本写入失败"
            assert "AFTER secondary "+status+" 续写丙 续写丙 续写乙 false true" in log
        else:
            status="已保存" if baseline else "保存失败，请复制备份"
            if not baseline:assert "恢复前写入失败" in log and "当前修改尚未保存" not in log
            assert ("FAIL POINTER" in log)==baseline
            assert "AFTER "+phase+" "+status+" 续写乙 基线甲 基线甲 true false" in log
    if phase!="discard":
        body={"seed":"基线甲","cold":"基线甲","retry":"续写乙","saved":"续写乙","secondary":"续写丙"}.get(phase,"海风")
        assert "END "+phase+" 已保存 "+(body+" ")*3+"true true" in log
    main=next(d.glob("Library/**/inkboat-library.json")).read_bytes()
    assert main==next(d.glob("Library/**/inkboat-recovery.json")).read_bytes()
    print("BOTH",phase,hashlib.sha256(main).hexdigest(),flush=True)
print("REPRODUCED" if baseline else "PASS", "primary, secondary, failed restore, retry, cold start, final restore")
