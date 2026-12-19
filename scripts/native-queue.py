"""Real NSH restarts, no network permissions, synthetic generation port."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("def raw(v)")[0]
exec(compile(setup,"queue-setup","exec"))
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
src=src.replace("    runLocal,",'''    runLocal:async(model,input,task)=>{
      console.log("SYNTHETIC",model,input);
      return {task,model,time:123,output:"合成断点结果",inputTokens:7,outputTokens:6,applied:false};
    },''')
for phase in range(4):
    probe='''
    const q=app.queue,phase=PHASE;
    if(phase===0){q.start()}
    if(phase===1){model.set("fixture");await Promise.all([q.generate(),q.generate()])}
    if(phase===2){q.advance(true);q.advance(true)}
    await repo.drain();await new Promise(r=>setTimeout(r,850));
    console.log("STATE",phase,q.pending().length,b().runs.length,c().body||"空白",q.output()?.output||"无",status());
    console.log("FILES",JSON.stringify([mainPath,backupPath]));
    setTimeout(()=>Application.quit(),300);
    '''.replace("PHASE",str(phase))
    (d/"App.tsx").write_text(src.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    log=result.stdout+result.stderr
    print(log,flush=True)
    assert log.count("SYNTHETIC")==int(phase==1)
    assert f"STATE {phase} "+["1 0 空白 无","1 1 空白 合成断点结果","0 1 合成断点结果 无","0 1 合成断点结果 无"][phase]+" 已保存" in log
    paths=json.loads(log.split("FILES ")[1].splitlines()[0])
    main,backup=[Path(p).read_bytes() for p in paths]
    assert main==backup
    if phase==3:assert last==main
    last=main
    print("BOTH",hashlib.sha256(main).hexdigest())
print("PASS")
