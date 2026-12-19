"""Wait ten real minutes in an isolated, instrumented native host."""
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
src=src.replace('status.set(raw == null ? "尚未写入" : "已保存");','''status.set(raw == null ? "尚未写入" : "已保存");
setTimeout(async()=>{
  const text="正常计时合成稿甲，第二段。";
  edit(()=>{prefs().minutes=10;write(c(),text);});
  console.log("EDIT",new Date().toISOString(),text);
  const poll=setInterval(async()=>{
    if(!backupStatus().includes("文件备份 1"))return;
    clearInterval(poll);
    console.log("BACKUP",new Date().toISOString(),backupStatus());
    edit(()=>write(c(),"归档之后的合成稿乙"));
    slotInput.set("1");await loadSlot();append();
    console.log("RESTORED",new Date().toISOString(),data().books.length,c().body);
    setTimeout(()=>Application.quit(),1500);
  },1000);
},100);''')
(d/"App.tsx").write_text(src)
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=str(sock.getsockname()[1])
print(d,port,time.ctime(),flush=True)
result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},timeout=800)
assert result.returncode==0
slots=sorted(d.glob("Library/**/inkboat-auto-*.json"))
expected="正常计时合成稿甲，第二段。"
assert len(slots)==1 and json.loads(slots[0].read_text())["books"][0]["chapters"][0]["body"]==expected
saved=json.loads(next(d.glob("Library/**/inkboat-library.json")).read_text())
assert [b["chapters"][0]["body"] for b in saved["books"]]==["归档之后的合成稿乙",expected]
print("PASS: archive and both live copies match",time.ctime())
