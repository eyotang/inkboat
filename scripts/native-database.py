"""Isolated synthetic SQLite round trip. Uses a fixture picker and injects explicit faults before valid filesystem IO."""
import sqlite3, base64, hashlib, json, os, shutil, socket, subprocess, tempfile, time
from pathlib import Path

root = Path(__file__).resolve().parent.parent
run = Path(tempfile.mkdtemp(prefix="database-",dir=root/".tools"))
print("Isolated run",run.name,flush=True)
for folder in ("assets","vendor","src"):
    shutil.copytree(root/folder,run/folder)
fixture=run/"fixture"
fixture.mkdir()
source=fixture/"ew-writing.db"
def upstream(mode,path):
    subprocess.run(["node","scripts/database-source.mjs",mode,path],cwd=root,check=True)
upstream("fixture",source)
original=hashlib.sha256(source.read_bytes()).digest()
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.database"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
config["capabilities"]["fs"]["read"].append(str(fixture))
(run/"nsh.json").write_text(json.dumps(config))
paths=[str(f.relative_to(fixture)) for f in fixture.rglob("*") if f.is_file()]
old=fixture/"catalog.sqlite"
with sqlite3.connect(old, uri=True) as db:
    db.execute("ATTACH DATABASE ? AS fixture",(source.as_uri()+"?mode=ro",))
    for table in ["local_books","local_book_groups","local_volumes","local_chapters","chapter_contents","chapter_versions"]:
        db.execute(f"CREATE TABLE main.{table} AS SELECT * FROM fixture.{table}")
    payload=json.loads(db.execute("SELECT payload FROM main.local_books").fetchone()[0])
    payload["coverUrl"]="data:image/png;base64,"+base64.b64encode((fixture/payload["coverUrl"]["__ewAsset"]).read_bytes()).decode()
    db.execute("UPDATE main.local_books SET payload=?",(json.dumps(payload),))
db.close()
old_original=old.read_bytes()
harness=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
harness='import {renameSection,sectionAt} from "./src/core/sections";\nimport {volumeSummary,setVolumeSummary} from "./src/core/materialVolumes";\n'+harness
harness=harness.replace('/* SETUP */','''
  disk.pick=async()=>({name:"catalog.sqlite",file:{text:async()=>"",arrayBuffer:async()=>(await disk.readBytes(ROOT+"/catalog.sqlite")).buffer}});
  disk.pickDatabaseFolder=async()=>FILES.map(key=>({
    relativePath:"fixture/"+key,size:1,
    file:{arrayBuffer:async()=>(await disk.readBytes(ROOT+"/"+key)).buffer}
  }));
'''.replace("FILES",json.dumps(paths)).replace("ROOT",json.dumps(str(fixture))))
harness=harness.replace('/* PROBE */','''
  try{
    const ensure=(ok:boolean,note:string)=>{if(!ok)throw Error(note)};
    if(b().name!=="渡船"){
      const select=disk.pickDatabaseFolder;
      disk.pickDatabaseFolder=async()=>[...(await select()),{relativePath:"fixture/ew-writing.db-wal",size:32,file:null}];
      await stageZip("folder");
      ensure(!app.exchange.staged()&&zipMessage().includes("日志"),"WAL");
      disk.pickDatabaseFolder=async()=>(await select()).filter(f=>f.relativePath.endsWith(".db"));
      await stageZip("folder");
      ensure(!app.exchange.staged()&&zipMessage().includes("附件缺失"),"asset");
      ensure(data().books.length===1,"partial import");
      console.log("WAL AND MISSING ASSET REJECTED");
      disk.pickDatabaseFolder=select;
      await stageZip("folder");
      console.log("PREVIEW",zipMessage());
      ensure(!!app.exchange.staged(),"preview");
      ensure(data().books.length===1,"wrote before confirmation");
      await restoreZip(false);
      console.log("APPEND",zipMessage());
      ensure(b().name==="渡船"&&c().body==="海风"&&b().index===1&&b().chapters[0].body==="","fixture");
      ensure(b().cards[0].title==="阿白"&&!app.session.provenance.pending(b()).length,"reference");
      ensure(volumeSummary(b(),"空卷")==="远航"&&b().originalGroup==="江南","directory");
      edit(()=>{
        renameSection(b(),sectionAt(b(),"volume",1)!,"外海");
        setVolumeSummary(b(),"外海","新航线");
        write(c(),"海风回来了！");
      });
      await new Promise(resolve=>setTimeout(resolve,900));
      ensure(await readCopy()===await readFile(mainPath),"writeback");
      console.log("SOURCE SAVED",status());
    }else{
      ensure(data().books.length===1&&c().body==="海风回来了！"&&c().history.includes("旧稿"),"reopen");
      ensure(!app.session.provenance.pending(b()).length,"provenance");
      const query=disk.query;
      disk.query=async (path,sql)=>{
        const rows=await query(path,sql);
        if(path.endsWith("/pending.db")&&sql.includes(" FROM chapter_contents "))rows[0].wordCount=99;
        return rows;
      };
      await saveZip(false,true);
      await saveZip(false,true);
      ensure(zipMessage().includes("回读不一致"),"bad readback");
      console.log("CHANGED READBACK REJECTED");
      disk.query=query;
      await saveZip(false,true);
      ensure(app.exchange.confirmDatabase(),"missing export approval");
      await saveZip(false,true);
      console.log("EXPORT",zipMessage());
      ensure(zipMessage().includes("已逐行回读校验"),"database export");
      const long="稿子🚢".repeat(900000);
      const file=disk.dataDir+"/long.json";
      await disk.atomic(file,long);
      ensure((await disk.readText(file))===long,"large Unicode");
      let blocked=false;
      try {await disk.atomic(file,new Uint8Array(64*1024*1024+1))}catch{blocked=true}
      ensure(blocked&&await disk.readText(file)===long,"failed write changed previous file");
      console.log("LARGE FILE PRESERVED AFTER REJECTED WRITE");
      await pickLibrary();
      ensure(buffer()&&data().books.length===1,"legacy preview "+message());
      await append();
      ensure(data().books.length===2&&b().index===1&&c().body==="海风"&&c().history.includes("旧稿"),"legacy append");
      ensure(b().originalCover.startsWith("data:image/png;base64,")&&b().originalGroup==="江南"&&volumeSummary(b(),"空卷")==="远航","legacy metadata");
      ensure(compatible(b()).volumes[1].id===-105&&b().chapters[0].body==="","legacy directory");
      await repo.drain();
      console.log("LEGACY APPEND VERIFIED");
      console.log("DATABASE VERIFIED");
    }
  }catch(error){console.log("FAIL",String(error),error?.stack)}
  Application.quit();
''')
(run/"App.tsx").write_text(harness)
for phase in range(2):
    with socket.socket() as s:
        s.bind(("127.0.0.1",0))
        port=str(s.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=run,
        env={**os.environ,"HOME":str(run)},capture_output=True,text=True,timeout=90)
    output=result.stdout+result.stderr
    print(output[-2200:],flush=True)
    assert ("SOURCE SAVED" if phase==0 else "DATABASE VERIFIED") in output and "FAIL" not in output
assert hashlib.sha256(source.read_bytes()).digest()==original
assert old.read_bytes()==old_original
copies=[p.read_bytes() for p in run.glob("Library/**/legacy-*.sqlite")]
assert source.read_bytes() in copies and old_original in copies
destinations=list(run.glob("Library/**/inkboat-*/ew-writing.db"))
assert len(destinations)==1
assert not list(run.glob("Library/**/inkboat-*/pending.db"))
destination=destinations[0]
assert destination!=source
upstream("verify",destination)
saved=next(run.glob("Library/**/inkboat-library.json")).read_bytes()
assert saved==next(run.glob("Library/**/inkboat-recovery.json")).read_bytes()
books=json.loads(saved)["books"]
assert [b["name"] for b in books]==["渡船","渡船"]
assert [b["volumeNames"] for b in books]==[["汀洲","外海"],["汀洲","空卷"]]
assert [b["index"] for b in books]==[1,1]
assert [[c["body"] for c in b["chapters"]] for b in books]==[["","海风回来了！"],["","海风"]]
print("PASS independent same-title books, main/recovery equality and both input copies unchanged")
