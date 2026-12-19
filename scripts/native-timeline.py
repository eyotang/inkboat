"""Synthetic NSH development host, no network routes, event probes only in the temporary copy."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-mixed.py").read_text().split("for phase in range(2):")[0]
sys.argv.append("--capture")
exec(compile(setup,"fields","exec"))
cards=d/"src/overlays/Cards.tsx"
cards.write_text(cards.read_text().replace('<Scroll testID="cardScroll"', '<Scroll ref={r=>{setTimeout(()=>r.scrollTo({y:230,animated:false}),700)}} testID="cardScroll"'))
if sys.argv[1]=="roles":
    panel=d/"src/overlays/Character.tsx"
    panel.write_text(panel.read_text().replace("expanded = signal(false)","expanded = signal(true)"))
for width in [756]:
  for theme in ["light"]:
    config["id"]="local.inkboat.timeline"+str(time.time_ns())
    (d/"nsh.json").write_text(json.dumps(config))
    template=src.replace('<Window id="main">','<Window id="main" defaultSize={{width:WIDTH,height:760}}>').replace("WIDTH",str(width))
    code=template.replace("/* PROBE */",'''
    edit(()=>{data().preferences.theme="THEME";c().body="合成样稿";b().cards=["2025-02-20 靠岸","2025-02-01 出航","2025-02-08 遇雾"].map(title=>({kind:"时间线",title,content:title,removed:false}))});
    const m=app.cards,r=app.relations;
    m.show("时间线");m.selected.set(b().cards[0]);r.toggle();r.label.set("因果");r.link(b().cards[2]);
    setTimeout(()=>{console.log("手排",r.nodes().map(x=>x.title));r.byDate.set(true)},2300);
    setTimeout(()=>{console.log("日期",r.nodes().map(x=>x.title));Application.quit()},4250);
    '''.replace("THEME",theme))
    if sys.argv[1]=="long":
        for suffix in ("靠岸","出航","遇雾"):
            code=code.replace(" "+suffix," "+"同名船队穿过遥远的海峡"*3+suffix)
    if sys.argv[1]=="roles":
        code=template.replace("/* PROBE */","""
    edit(()=>{data().preferences.theme="light";c().body="合成样稿";b().cards=["南岸","北岸"].map(group=>({kind:"角色",title:"船长",content:"合成备注",character:{group,aliases:["阿蓝"],role:1,gender:1,age:"廿一",tags:["领航","夜航"]},removed:false}))});
    const m=app.cards;m.show("角色");m.selected.set(b().cards[0]);
    setTimeout(()=>{edit(()=>{data().preferences.theme="dark"});console.log("仅合成角色",m.active()?.character)},2350);
    setTimeout(()=>Application.quit(),4250);
        """)
    (d/"App.tsx").write_text(code)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d),"CFFIXED_USER_HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    start=time.monotonic()
    for name,at in zip(["light","dark"] if sys.argv[1]=="roles" else ["manual","date"],[1.99,3.65]):
        time.sleep(max(0,start+at-time.monotonic()))
        if p.poll()!=None:print(p.communicate()[0]);raise Exception("host quit")
        children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
        assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
        win=subprocess.check_output([d/"win",children[0]]).decode().strip()
        assert win.isdecimal()
        subprocess.run(["screencapture","-x","-o","-l",win,root/f"evidence/timeline-{sys.argv[1]}-{name}.png"],check=True)
        print(config["id"],theme,name,win,flush=True)
    print(p.communicate(timeout=10)[0])
