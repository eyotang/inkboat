"""Historical b2db4f5 in independent NSH development hosts. No product app control."""
from pathlib import Path
import sys
setup=Path(__file__).with_name("native-mixed.py").read_text().split("for phase in range(2):")[0]
sys.argv.append("--capture")
exec(compile(setup,"history","exec"))
import io,tarfile
ref="b2db4f535df6bd3b1f04f7d740ca065647d034c3"
shutil.rmtree(d/"src")
tree=subprocess.check_output(["git","archive",ref,"src","tests/NativeHarness.tsx","nsh.json"],cwd=root)
with tarfile.open(fileobj=io.BytesIO(tree)) as tar:tar.extractall(d,filter="data")
src=(d/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
config=json.loads((d/"nsh.json").read_text())
config["capabilities"].update(application=True,network={"hosts":[]})
editor=d/"src/workspace/Editor.tsx"
editor.write_text(editor.read_text().replace('<Scroll class="flex-1">','<Scroll ref={r=>setTimeout(()=>r.scrollToEnd({animated:false}),800)} class="flex-1">'))
for width in [500,640]:
 for theme in ["dark","light"]:
    config["id"]="local.inkboat.history"+str(time.time_ns())
    (d/"nsh.json").write_text(json.dumps(config))
    code=src.replace('<Window id="main">','<Window id="main" defaultSize={{width:WIDTH,height:720}}>').replace("WIDTH",str(width)).replace("/* PROBE */",'''
    edit(()=>{data().preferences.theme="THEME";c().body="隔离长历史";b().runs=Array.from({length:30},(_,i)=>({task:"续写",model:"fixture-"+i,output:"合成记录"+i,time:1700000000000-i*1000,inputTokens:1,outputTokens:1,applied:false}))});
    enter();app.navigation.section.set("模型草稿");
    setTimeout(()=>{review(b().runs[29]);console.log("selected",app.assistant.activeRun()?.output,c().body)},2800);
    setTimeout(()=>Application.quit(),4600);
    '''.replace("THEME",theme))
    (d/"App.tsx").write_text(code)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0));port=str(sock.getsockname()[1])
    p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d),"CFFIXED_USER_HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    time.sleep(2.15)
    if p.poll()!=None:print(p.communicate()[0]);raise Exception("host quit")
    children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
    assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
    win=subprocess.check_output([d/"win",children[0]]).decode().strip()
    assert win.isdecimal()
    dest=root/f"evidence/fields-{theme}-{width}.png"
    subprocess.run(["screencapture","-x","-o","-l",win,dest],check=True)
    print(ref,config["id"],theme,width,win,subprocess.check_output(["sips","-g","pixelWidth","-g","pixelHeight",dest],text=True).splitlines()[1:],flush=True)
    log=p.communicate(timeout=10)[0];print(log,flush=True)
    assert "selected 合成记录29 隔离长历史" in log
