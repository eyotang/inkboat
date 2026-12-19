"""Synthetic NSH development host, no network routes, event probes only in the temporary copy."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-mixed.py").read_text().split("for phase in range(2):")[0]
sys.argv.append("--capture")
exec(compile(setup,"fields","exec"))
field=d/"src/ui/Field.tsx"
code=field.read_text().replace("testID={p.testID}",'''testID={p.testID}
ref={r=>setTimeout(()=>{r.focus();console.log("focus requested",p.testID)},1700)}''').replace("onFocus={() => focused.set(true)}",'onFocus={()=>{focused.set(true);console.log("focused",p.testID)}}')
field.write_text(code)
for theme in ["dark","light"]:
    config["id"]="local.inkboat.fields"+str(time.time_ns())
    (d/"nsh.json").write_text(json.dumps(config))
    code=src.replace('<Window id="main">','<Window id="main" defaultSize={{width:756,height:443}}>').replace("/* PROBE */",'''
    edit(()=>{data().preferences.theme="THEME";c().body="隔离合成文字";});
    app.palette.visible.set(true);app.studio.opened.set(true);app.palette.detail.set("Agent 写作");
    setTimeout(()=>app.studio.question.set("合成问题 · 渡口的风从哪里来？"),3100);
    setTimeout(()=>{app.palette.toggle();app.cards.show("灵感")},4700);
    setTimeout(()=>app.cards.query.set("合成素材 · 灯塔"),7800);
    setTimeout(()=>Application.quit(),9700);
    '''.replace("THEME",theme))
    (d/"App.tsx").write_text(code)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d),"CFFIXED_USER_HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    start=time.monotonic()
    for name,at in zip(["agent-empty","agent-focus","agent-value","cards-empty","cards-focus","cards-value"],[1.35,2.8,4.2,5.95,7.4,9.0]):
        time.sleep(max(0,start+at-time.monotonic()))
        if p.poll()!=None:print(p.communicate()[0]);raise Exception("host quit")
        children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
        assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
        win=subprocess.check_output([d/"win",children[0]]).decode().strip()
        assert win.isdecimal()
        subprocess.run(["screencapture","-x","-o","-l",win,root/f"evidence/fields-{theme}-{name}.png"],check=True)
        print(config["id"],theme,name,win,flush=True)
    print(p.communicate(timeout=10)[0])
