"""Synthetic picker, injected actions, unique offline host, isolated real files."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split('files["manifest.json"]=')[0]
exec(compile(setup,"synthetic","exec"))
key="idb/reference.json"
table=json.loads(files[key])
table["records"][0]["value"].update(version=1,bookId="1",characters=[dict(bookId="1",id=i,name=name) for i,name in enumerate(["甲","乙"],1)],characterRelations=[dict(bookId="1",id=3,fromId=1,toId=2,label="原关系",relationType="friend")])
files[key]=raw(table)
files["manifest.json"]=raw({"format":"ew-full-backup","version":2,"includesPrompts":True,"counts":{"groups":1,"books":1,"volumes":2,"chapters":1,"drafts":1,"versions":1,"fonts":1,"localStorageKeys":1,"idb":{"reference":1}},"checksums":{k:sha(v) for k,v in files.items()}})
with zipfile.ZipFile(d/"synthetic.zip","w",compression=zipfile.ZIP_DEFLATED) as z:
    for k,v in files.items():z.writestr(k,v)
source=(d/"synthetic.zip").read_bytes()
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
print(config["id"],config["capabilities"]["network"])
for phase in range(3):
    incoming=source if phase!=1 else outputs[0].read_bytes()
    probe="""
    try{
      const phase=PHASE;
      if(phase!==2){await stageZip();await restoreZip(false)}
      const m=app.cards;m.show("角色");
      const [a,beta]=b().cards;
      console.log("CHECK",phase,a.removed,c().body,c().history[0],beta.links?.[0]?.label);
      if(phase===0){
        edit(()=>{beta.links=[{to:a.node!,label:"反向"}]});
        m.selected.set(a);m.toggle();
      }
      if(phase===1){m.removed.set(true);m.selected.set(a);m.toggle()}
      await repo.drain();
      await saveZip();console.log("FIRST",zipMessage());
      app.exchange.cancelMerge();await saveZip();console.log("CANCEL",zipMessage());
      await saveZip();console.log("FINAL",zipMessage(),await readFile(mainPath)===await readFile(backupPath));
    }catch(e){console.log("ERROR",String(e))}
    Application.quit();
    """.replace("PHASE",str(phase))
    (d/"App.tsx").write_text(src.replace("/* SETUP */",'disk.pick=async()=>({name:"test.zip",file:{arrayBuffer:async()=>new Uint8Array('+str(list(incoming))+').buffer}});').replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d),"CFFIXED_USER_HOME":str(d)},capture_output=True,text=True,timeout=22)
    log=result.stdout+result.stderr
    print(log,flush=True)
    assert f'CHECK {phase} {"true" if phase==1 else "false"} 海风 旧稿' in log
    assert log.count("包含角色废稿或双向关系")==2 and "FINAL 已导出" in log and ".zip true" in log
    outputs=sorted(d.glob("Library/**/inkboat-*.zip"))
    assert len(outputs)==phase+1
    with zipfile.ZipFile(outputs[-1]) as z:
        doc=json.loads(z.read(key))["records"][0]["value"]
        assert doc["characters"][0].get("inkboatRemoved",False)==(phase==0)
        assert doc["characterRelations"]==[dict(bookId="1",id=3,fromId=1,toId=2,label="原关系",relationType="friend",inkboatReverseLabel="反向")]
        for name,value in files.items():
            if name not in (key,"manifest.json"):assert z.read(name)==value or json.loads(z.read(name))==json.loads(value)
assert any(p.read_bytes()==source for p in d.glob("Library/**/source-*.zip"))
print("PASS",sha(source))
