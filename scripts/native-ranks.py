"""Read only the public leaderboard endpoint in an isolated host."""
import pathlib,tempfile,shutil,os,subprocess,time,json,socket
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="timer-",dir=root/".tools"))
for f in ("library.ts","tools.ts","calendar.ts","legacy.ts","online.ts","workflow.ts","archive.ts"):
    shutil.copy(root/f,d)
shutil.copytree(root/"assets",d/"assets");shutil.copytree(root/"vendor",d/"vendor")
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.timer"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":["www.qimao.com"]})
(d/"nsh.json").write_text(json.dumps(config))
src='import {Application} from "nsh/desktop";\n'+(root/"App.tsx").read_text()
trigger='status.set(raw == null ? "尚未写入" : "已保存");'
src=src.replace('await revealPath(path);','console.log("CSV SAVED");').replace(trigger,trigger+"""
    setTimeout(async()=>{
      for(const [girl,kind] of [[false,1],[true,2],[false,4],[false,1]]){
        await loadRanks(girl,1,kind);
        console.log("RANK",rankTitle(),currentRows().length,"PREVIOUS",ranks().includes("对比上次读取"));
        if(currentRows().length)await exportRanks();
      }
      Application.quit();
    },250);
""")
(d/"App.tsx").write_text(src)
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=str(sock.getsockname()[1])
result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=70)
print(result.stdout,result.stderr)
import csv
files=list(d.glob("Library/**/qimao-*.csv"))
for f in files:
    with f.open(encoding="utf-8-sig") as data:
        rows=list(csv.reader(data))
        assert len(rows)>1 and all(len(row)==5 for row in rows)
print("CSV FILES",len(files))
assert len(files)==4 and "PREVIOUS true" in result.stdout+result.stderr
