"""NSH development host only. Synthetic narrow layout with network disabled."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-mixed.py").read_text().split("for phase in range(2):")[0]
sys.argv.append("--capture")
exec(compile(setup,"contrast","exec"))
for theme in ["dark","light"]:
    code=src.replace('<Window id="main">','<Window id="main" defaultSize={{width:640,height:720}}>').replace("/* PROBE */",'''
    edit(()=>{data().preferences.theme="THEME";c().body="江雾散尽，渡口来信。"});
    enter();model.set("fixture-local");idea.set("渡口");app.navigation.section.set("模型草稿");
    setTimeout(()=>{app.navigation.section.set("");app.navigation.query.set("渡口");app.navigation.drawer.set(true)},2900);
    setTimeout(()=>Application.quit(),5300);
    '''.replace("THEME",theme))
    (d/"App.tsx").write_text(code)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    for name in ["model","search"]:
        time.sleep(2)
        if p.poll()!=None:print(p.communicate()[0]);raise Exception("host quit")
        children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
        assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
        win=subprocess.check_output([d/"win",children[0]]).decode().strip()
        assert win.isdecimal()
        subprocess.run(["screencapture","-x","-o","-l",win,root/f"evidence/settled-{theme}-{name}.png"],check=True)
        print(theme,name,win,flush=True)
    print(p.communicate(timeout=10)[0])
