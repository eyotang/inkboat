"""Independent Python ZIP fixture, native NSH file IO, mocked picker only."""
from pathlib import Path
import shutil,tempfile,time,subprocess,socket,os,json,hashlib,zipfile
root=Path(__file__).resolve().parent.parent
d=Path(tempfile.mkdtemp(prefix="zip-",dir=root/".tools"))
for f in root.glob("*.ts"):
    shutil.copy(f,d)
for name in ["assets","vendor"]:
    shutil.copytree(root/name,d/name)
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.zip"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
(d/"nsh.json").write_text(json.dumps(config))
def raw(v):return json.dumps(v,ensure_ascii=False).encode()
def sha(v):return hashlib.sha256(v).hexdigest()
doc={"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"海","marks":[{"type":"bold"}]},{"type":"text","text":"风","marks":[{"type":"italic"}]}]}]}
lib={"groups":[{"id":10,"title":"分组"}],"books":[{"id":1,"groupId":"10","title":"合成","lastChapterId":3,"author":"作者","cover":"封面"}],"volumes":[{"id":2,"title":"空卷","bookId":"1","sortNo":1},{"id":4,"title":"主卷","bookId":"1","sortNo":2}],"chapters":[{"id":3,"volumeId":"4","bookId":"1","title":"首章","sortNo":1,"planMeta":{"topic":"海"}}]}
w={"chapters":[{"chapterId":3,"bookId":"1","userId":"guest","storageKey":"guest:1:3","textContent":"海风","contentJson":doc}],"versions":[{"chapterId":3,"bookId":"1","userId":"guest","id":"v1","createdAt":123,"textContent":"旧稿","contentJson":None}],"settings":[{"key":"fixture","value":"1"}]}
files={"library.json":raw(lib),"writing.json":raw(w),"local-storage.json":raw({"ew-test":"fixture"}),"fonts.json":raw([{"id":"font1","name":"字库"}]),"fonts/font1":bytes(range(256)),"idb/reference.json":raw({"db":"ew-local-reference","store":"book-reference","keyPath":None,"records":[{"key":"1","value":{"file":{"__ewBlob":True,"entry":"idb-blobs/reference/0","type":"application/octet-stream"}}}]}),"idb-blobs/reference/0":bytes(range(255,-1,-1))*8,"prompts/合成.md":"合成提示词".encode()}
files["manifest.json"]=raw({"format":"ew-full-backup","version":2,"includesPrompts":True,"counts":{"groups":1,"books":1,"volumes":2,"chapters":1,"drafts":1,"versions":1,"fonts":1,"localStorageKeys":1,"idb":{"reference":1}},"checksums":{k:sha(v) for k,v in files.items()}})
with zipfile.ZipFile(d/"synthetic.zip","w",compression=zipfile.ZIP_DEFLATED) as z:
    for k,v in files.items():z.writestr(k,v)
source=(d/"synthetic.zip").read_bytes()
src='import {Application} from "nsh/desktop";\n'+(root/"App.tsx").read_text()
src=src.replace('await Picker.pickFiles()', '[{name:"test.zip",file:{arrayBuffer:async()=>new Uint8Array('+str(list(source))+').buffer}}]')
src=src.replace('await revealPath(path);','console.log("EXPORT PATH",path);')
for phase in range(3):
    probe='''
    setTimeout(async()=>{
      try {
        const phase=PHASE;
        if(phase===0){
          await stageZip();console.log("STAGE",zipMessage());
          await restoreZip(false);
        }
        if(phase===1){
          await stageZip();await restoreZip(true);
          console.log("BEFORE CONFIRM",data().books.length);
          await restoreZip(true);
        }
        console.log("LIBRARY",phase,data().books.length,b().volumeNames.join(","),c().body,c().history[0]);
        await saveZip();console.log("ZIP",zipMessage());
      }catch(e){console.log("ERROR",String(e));}
      Application.quit();
    },150);
    '''.replace('PHASE',str(phase))
    trigger='status.set(raw == null ? "尚未写入" : "已保存");'
    assert trigger in src
    (d/"App.tsx").write_text(src.replace(trigger,trigger+probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=25)
    log=result.stdout+result.stderr
    print(log,flush=True)
    assert f'LIBRARY {phase} {2 if phase==0 else 1} 空卷,主卷 海风 旧稿' in log
    if phase==1:assert 'BEFORE CONFIRM 2' in log
    outputs=sorted(d.glob("Library/**/inkboat-*.zip"))
    assert len(outputs)==phase+1
    with zipfile.ZipFile(outputs[-1]) as z:
        assert z.testzip()==None and set(z.namelist())==set(files)
        manifest=json.loads(z.read("manifest.json"))
        for name,value in files.items():
            if name=="manifest.json":continue
            assert sha(z.read(name))==manifest["checksums"][name]
            if name in ("library.json","writing.json"):assert json.loads(z.read(name))==json.loads(value)
            else:assert z.read(name)==value
        print("MATCH catalog, writing, every binary, settings, prompt and manifest hashes",flush=True)
assert next(d.glob("Library/**/source-*.zip")).read_bytes()==source
assert len(json.loads(next(d.glob("Library/**/before-restore-*.json")).read_text())["books"])==2
print("PASS source SHA256",sha(source))
