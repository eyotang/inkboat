"""Exercise the native importer with a stubbed picker and synthetic five-table database."""
import pathlib, tempfile, shutil, os, subprocess, json, time, sqlite3, hashlib
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="legacy-",dir=root/".tools"))
for f in ("library.ts","tools.ts","calendar.ts","legacy.ts","online.ts","workflow.ts"):
    shutil.copy(root/f,d)
shutil.copytree(root/"assets",d/"assets")
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.fixture"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
(d/"nsh.json").write_text(json.dumps(config))
db=sqlite3.connect(d/"source.db")
db.executescript((root/"migration.spec.mjs").read_text().split("db.exec(`")[1].split("`")[0])
db.executescript("""
INSERT INTO local_volumes VALUES(6,'1','{"title":"空卷"}',2,NULL);
UPDATE local_books SET payload='{"summary":"摘要","author":"作者甲","cover":"封面甲","groupId":9}';
UPDATE chapter_contents SET payload='{"textContent":"稿","contentJson":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"稿","marks":[{"type":"bold"}]}]}]}}';
INSERT INTO local_chapters VALUES(7,'1','3','{"title":"前章"}',0,NULL);
INSERT INTO chapter_contents VALUES('1',7,'{"textContent":"序"}');
""")
db.close()
source=(d/"source.db").read_bytes()
src='import {Application} from "nsh/desktop";\n'+(root/"App.tsx").read_text()
src=src.replace('await Picker.pickFiles()', '[{name:"source.db",file:{arrayBuffer:async()=>new Uint8Array('+str(list(source))+').buffer}}]')
src=src.replace('status.set(raw == null ? "尚未写入" : "已保存");','''status.set(raw == null ? "尚未写入" : "已保存");
setTimeout(async()=>{
  if(!raw){await pickLibrary();console.log("PICK",message());append();}
  await new Promise(resolve=>setTimeout(resolve,900));
  const copy=decode(JSON.stringify(data()));
  const book=copy.books[1];
  console.log("EXPORT",status(),book.volumeNames.join(","),book.chapters.map(c=>c.body).join(","),book.chapters[1].formatted.doc.content[0].content[0].marks[0].type);
  Application.quit();
},120);''')
(d/"App.tsx").write_text(src)
for phase in range(2):
    result=subprocess.run([root/".tools/nsh/bin/nsh","run"],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
    print(result.stdout,result.stderr,flush=True)
    assert "卷甲,空卷 序,稿 bold" in result.stdout+result.stderr
    b=json.loads(next(d.glob("Library/**/inkboat-library.json")).read_text())["books"][1]
    assert json.loads(b["legacy"]["book"]["payload"])==dict(summary="摘要",author="作者甲",cover="封面甲",groupId=9)
    assert next(d.glob("Library/**/legacy-*.sqlite")).read_bytes()==source==(d/"source.db").read_bytes()
    print("SOURCE AND ARCHIVE MATCH",hashlib.sha256(source).hexdigest())
