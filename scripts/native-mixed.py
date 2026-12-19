"""Native editor session commands on synthetic data; capture only this host's own window."""
import pathlib,tempfile,shutil,os,subprocess,time,json,socket,sys
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="mixed-",dir=root/".tools"))
for f in root.glob("*.ts"):shutil.copy(f,d)
for folder in ("assets","vendor"):shutil.copytree(root/folder,d/folder)
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.mix"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
(d/"nsh.json").write_text(json.dumps(config))
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
capture="--capture" in sys.argv
if capture:
    (d/"window.swift").write_text("""
import CoreGraphics
import Foundation
let pid=Int(CommandLine.arguments[1])!
let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],0) as! [[String:Any]]
for w in windows where w[kCGWindowOwnerPID as String] as? Int == pid && w[kCGWindowLayer as String] as? Int == 0 {
 let b=w[kCGWindowBounds as String] as! [String:Any]
 if (b["Width"] as? Double ?? 0)>400 {print(w[kCGWindowNumber as String]!); break}
}
""")
    subprocess.run(["swiftc","window.swift","-o","win"],cwd=d,check=True)
for phase in range(2):
    probe="""
    setTimeout(()=>{
      if(PHASE===0){
        edit(()=>{
          b().name="海潮来信";
          c().title="第1章　渡口";
          write(c(),"薄雾笼罩着渡口，海风吹动窗帘。\\n桅杆后面，晨光一点点照亮旧船。");
        });
      }
      enter();typesetting.set(c());
    },150);
    """.replace("PHASE",str(phase))
    trigger='/* PROBE */'
    actions="""
    setTimeout(()=>{
      if(PHASE===0){
        session.run({command:"setTextSelection",pos:1,head:8});
        session.run({command:"toggleMark",name:"bold"});
        session.run({command:"setTextSelection",pos:9,head:15});
        session.run({command:"toggleMark",name:"italic"});
        session.run({command:"setTextSelection",pos:11,head:11});
        session.run({command:"insertText",text:"轻轻"});
        save();
        p.save(()=>snapshot(target));
        p.save(()=>write(target,target.body+"潮声渐近。"));
        p.save(()=>snapshot(target));
        p.save(()=>restore(target,1));
      }
      console.log("SYNTHETIC",PHASE,JSON.stringify(target.formatted));
      setTimeout(()=>Application.quit(),HOLD);
    },400);
    """.replace("PHASE",str(phase)).replace("HOLD","5000" if capture and phase==1 else "850")
    (d/"App.tsx").write_text(src.replace(trigger,probe))
    view="src/workspace/Typeset.tsx"
    marker="cleanup(() => session.dispose());"
    (d/view).write_text('import {Application} from "nsh/desktop"; import {snapshot,restore,write} from "../core/library";'+(root/view).read_text().replace(marker,marker+actions))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    if capture and phase==1:
        time.sleep(2)
        children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
        assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
        window=subprocess.check_output([d/"win",children[0]]).decode().strip()
        if window.isdecimal():
            result=subprocess.run(["screencapture","-x","-o","-l",window,root/"evidence/refactor-window.png"])
            print("WINDOW",window,"CAPTURE",result.returncode,flush=True)
    try:
        log=p.communicate(timeout=12)[0]
    except subprocess.TimeoutExpired as error:
        print((error.output or b"").decode(errors="replace"),flush=True)
        if p.poll() is None and os.getpgid(p.pid)==p.pid:os.killpg(p.pid,15)
        p.wait()
        raise
    print(log,flush=True)
    c=json.loads(next(d.glob("Library/**/inkboat-library.json")).read_text())["books"][0]["chapters"][0]
    marks=[mark["type"] for block in c["rich"]["content"] for run in block["content"] for mark in run.get("marks",[])]
    assert "bold" in marks and "italic" in marks and "轻轻" in c["body"] and "潮声渐近" not in c["body"]
    assert c["formatted"]["doc"]==c["rich"] and c["formatted"]["body"]==c["body"]
    if phase==0:before=c
    else:assert c==before
print("PASS native command edits, selected snapshot, exact chapter after restart")
