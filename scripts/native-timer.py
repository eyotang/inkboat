"""Use a 20 ms minute in an isolated, instrumented native host."""
import pathlib,tempfile,shutil,os,subprocess,time,json,socket
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="timer-",dir=root/".tools"))
for f in ("library.ts","tools.ts","calendar.ts","legacy.ts","online.ts","workflow.ts","archive.ts"):
    shutil.copy(root/f,d)
shutil.copytree(root/"assets",d/"assets");shutil.copytree(root/"vendor",d/"vendor")
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.timer"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
(d/"nsh.json").write_text(json.dumps(config))
src='import {Application} from "nsh/desktop";\n'+(root/"App.tsx").read_text()
src=src.replace("prefs().minutes * 60000","prefs().minutes * 20").replace("}, 60000);","}, 20);")
src=src.replace('status.set(raw == null ? "尚未写入" : "已保存");','''status.set(raw == null ? "尚未写入" : "已保存");
setTimeout(async()=>{
  for(const m of [10,20,30]){
    edit(()=>{prefs().copies=2;prefs().minutes=m;write(c(),"合成"+m);});
    await new Promise(resolve=>setTimeout(resolve,m*20+350));
    console.log("TIMER",m,backupStatus());
  }
  for(const n of [0,1]) console.log("SLOT",n,decode(await readFile(timedPath(n),"utf8")).books[0].chapters[0].body);
  slotInput.set("2");await loadSlot();append();
  console.log("RESTORED",data().books.length,c().body);
  setTimeout(()=>Application.quit(),100);
},100);''')
(d/"App.tsx").write_text(src)
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=str(sock.getsockname()[1])
result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=15)
print(result.stdout,result.stderr)
assert "RESTORED 2 合成20" in result.stdout+result.stderr
slots=sorted(d.glob("Library/**/inkboat-auto-*.json"))
assert len(slots)==2 and "SLOT 0 合成30" in result.stdout+result.stderr and "SLOT 1 合成20" in result.stdout+result.stderr
