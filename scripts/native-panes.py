"""Open companion windows on isolated synthetic state. Capture only the spawned NSH PID."""
from pathlib import Path
setup=Path(__file__).with_name("native-mixed.py").read_text().split("for phase in range(2)")[0]
setup=setup.replace('capture="--capture" in sys.argv','capture=True').replace(" && w[kCGWindowLayer as String] as? Int == 0","").replace('if (b["Width"] as? Double ?? 0)>400 {print(w[kCGWindowNumber as String]!); break}','print(w[kCGWindowNumber as String]!,Int(b["Width"] as? Double ?? 0))')
exec(compile(setup,"pane-setup","exec"))
probe="""
    edit(()=>{
      b().name="潮汐"
      b().notes="一封没有署名的来信。"
      b().cards.push({title:"舟子",content:"他只在月光下出航。",kind:"角色",removed:false})
      c().title="第一章　海岸"
      write(c(),"黄昏时，细雨停了。")
    })
    enter()
    const m=app.panes
    setTimeout(()=>{
      m.show("phone",()=> <Phone app={app}/>)
      m.show("reference",()=> <Reference app={app}/>)
      m.show("pet",()=> <Companion app={app}/>)
    },200)
    setTimeout(()=>{
      m.width(390);m.shape("挖孔屏")
      edit(()=>{write(c(),c().body+"\\n码头亮起一盏灯，舟子看见远处的白帆。");b().notes="更新后的设定 · 港口入夜。"})
      m.resize(200)
    },700)
    setTimeout(()=>{
      for(const id of ["phone","reference","pet"]){
        const w=Window.get("inkboat-"+id)
        console.log("PANE",id,!!w?.state(),m.message())
        m.close(id)
      }
      setTimeout(()=>Application.quit(),300)
    },5000)
"""
(d/"App.tsx").write_text('import {Phone,Reference,Companion} from "./src/overlays/Panes";'+src.replace("/* PROBE */",probe))
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=str(sock.getsockname()[1])
p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
time.sleep(2.6)
if p.poll() is None:
    children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
    assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
    for line in subprocess.check_output([d/"win",children[0]]).decode().splitlines():
        window,width=line.split()
        if window.isdecimal() and width in ["480","360","200","160"]:
            result=subprocess.run(["screencapture","-x","-o","-l",window,root/("evidence/panes-"+width+".png")])
            print("WINDOW",window,width,"CAPTURE",result.returncode,flush=True)
log=p.communicate(timeout=15)[0]
print(log,flush=True)
for item in ["pet","reference","phone"]:assert "PANE "+item+" true" in log
print("PASS")
