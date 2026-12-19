"""Synthetic NSH development host, no network routes, event probes only in the temporary copy."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-mixed.py").read_text().split("for phase in range(2):")[0]
sys.argv.append("--capture")
exec(compile(setup,"fields","exec"))
cards=d/"src/overlays/Cards.tsx"
cards.write_text(cards.read_text().replace('<Scroll testID="cardScroll"', '<Scroll ref={r=>{for(const ms of [1400])setTimeout(()=>r.scrollToEnd({animated:false}),ms)}} testID="cardScroll"'))
for width in [756,500]:
  for theme in ["dark","light"]:
    config["id"]="local.inkboat.fields"+str(time.time_ns())
    (d/"nsh.json").write_text(json.dumps(config))
    code=src.replace('<Window id="main">','<Window id="main" defaultSize={{width:WIDTH,height:443}}>').replace("WIDTH",str(width)).replace("/* PROBE */",'''
    edit(()=>{data().preferences.theme="THEME";c().body="隔离合成文字";c().title="第1章 渡口的风吹过灯塔\\n沿岸的船都回来了";});
    app.cards.show("灵感");
    setTimeout(()=>{app.navigation.section.set("")},2300);
    setTimeout(()=>{edit(()=>{for(let i=1;i<=16;i++)b().cards.push({title:"合成素材"+i,kind:"灵感",content:"#海港 潮声"+i,removed:false})});app.cards.show("灵感")},2600);
    setTimeout(()=>{app.navigation.section.set("");app.manuscript.input(c().body+"收起后续写");},5900);
    setTimeout(async()=>{await repo.drain();console.log("verify",status(),c().body,decode(await readFile(mainPath)).books[0].chapters[0].body);Application.quit()},7900);
    '''.replace("THEME",theme))
    (d/"App.tsx").write_text(code)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d),"CFFIXED_USER_HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    start=time.monotonic()
    for name,at in zip(["empty","empty-end","many","many-end","write"],[1.16,2.25,3.75,5.49,7.45]):
        time.sleep(max(0,start+at-time.monotonic()))
        if p.poll()!=None:print(p.communicate()[0]);raise Exception("host quit")
        children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
        assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
        win=subprocess.check_output([d/"win",children[0]]).decode().strip()
        assert win.isdecimal()
        subprocess.run(["screencapture","-x","-o","-l",win,root/f"evidence/scroll-{width}-{theme}-{name}.png"],check=True)
        print(config["id"],theme,name,win,flush=True)
    print(p.communicate(timeout=10)[0])
