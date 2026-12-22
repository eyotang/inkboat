"""Run two complete, instrumented macOS windows against an isolated file library."""
import argparse, json, os, shutil, subprocess as sp, tempfile, time, plistlib
from pathlib import Path

root = Path(__file__).resolve().parent.parent
base = Path(tempfile.mkdtemp(prefix="inkboat-pair-",dir="/private/tmp"))
home = base/"home"
parser = argparse.ArgumentParser()
parser.add_argument("--recheck", type=Path, help="Previous isolated test build from this script")
prior = parser.parse_args().recheck
if prior:
    prior = prior.resolve()
    assert prior.parent == Path("/private/tmp") and prior.name.startswith("inkboat-pair-")
    assert prior.stat().st_uid == os.getuid() and prior.stat().st_mode & 0o077 == 0
    identity=json.loads((prior/"build/nsh.json").read_text())["id"]
    assert identity.startswith("local.inkboat.pair")
    assert identity.removeprefix("local.inkboat.pair").isdecimal()
else:
    identity = "local.inkboat.pair"+str(time.time_ns())
lib = home/"Library/Application Support"/identity
lib.mkdir(parents=True)
(home/"tmp").mkdir()
print("ISOLATED",base,flush=True)
stage = base/"build"
stage.mkdir()
config=json.loads((root/"nsh.json").read_text())
config["id"]=identity
config["capabilities"]["network"]={"hosts":[]}
config["dependencies"]={"inkboat-native":{"path":"ext/inkboat-native"}}
(stage/"nsh.json").write_text(json.dumps(config,ensure_ascii=False))
for name in ("src","assets","vendor","ext"):
    shutil.copytree(root/name,stage/name,ignore=shutil.ignore_patterns("target",".git"))
shutil.copy(root/"macos/App.tsx",stage/"App.tsx")
shutil.copy(root/"tests/StudyProcesses.fixture",stage/"probe.ts")
entry=stage/"src/entry/start.tsx"
assert entry.read_text().count("void app.session.load();")==1
entry.write_text('import {probe,simulated} from "../../probe";\n'+entry.read_text().replace("...networkServices()","...networkServices(), runLocal: simulated").replace("void app.session.load();","void app.session.load().then(()=>probe(app));"))
exe=root/".tools/nsh/bin/nsh"
out=base/"out"
out.mkdir()
app=out/"砚舟.app"
if prior:
    # Never use a recheck result for a different tree.
    for file in stage.rglob("*"):
        if file.is_file():
            assert file.read_bytes()==(prior/"build"/file.relative_to(stage)).read_bytes(), file
    sp.run(["ditto",prior/"out/砚舟.app",app],check=True)
else:
    sp.run([exe,"package","--target","macos","--out",out],cwd=stage,env={**os.environ,"CARGO_NET_OFFLINE":"true"},check=True)
    sp.run(["codesign","--force","--sign","-",app],check=True)
sp.run(["codesign","--verify","--deep","--strict",app],check=True)
info=plistlib.loads((app/"Contents/Info.plist").read_bytes())
binary=app/"Contents/MacOS"/info["CFBundleExecutable"]
print("BUILT",binary,flush=True)
# A synthetic local shelf and two different file formats of one book.
raw=sp.check_output(["node","--input-type=module","-e",'''import {initial} from "./src/core/library.ts";const d=initial();d.books[0].name="海风";d.books[0].chapters[0].body="原稿";console.log(JSON.stringify(d));'''],cwd=root)
main,copy=lib/"inkboat-library.json",lib/"inkboat-recovery.json"
main.write_bytes(raw)
copy.write_bytes(raw)
(lib/"storage.json").write_text(json.dumps({"library.v1":"@file","library.v1.backup":"@file"}))
for name,body in {"小舟.txt":"第一章 渡口\n一叶舟。\n第二章 河\n江上有风。","渡口.md":"# 第一章 渡口\n**一叶舟。**\n# 第二章 河\n江上有风。","江月.txt":"第一章 月\n新月隐入芦苇。","晚钟.txt":"第一章 钟\n钟声穿过长街。"}.items():
    (lib/name).write_text(body)
guard=base/"guard"
guard.write_text(f'''(version 1)
(allow default)
(deny file-read* file-write* (subpath "{Path.home()}"))
(deny file-write* (require-all (require-not (subpath "{base}")) (require-not (subpath "/dev"))))
(deny network-outbound (remote ip "*:*"))
(deny signal (target others))
''')
env=dict(HOME=str(home),CFFIXED_USER_HOME=str(home),TMPDIR=str(home/"tmp")+"/",PATH="/usr/bin:/bin:/usr/sbin:/sbin",XDG_DATA_HOME=str(home/"data"))
# Limit the check to standard windows of the two child processes. No screen capture.
(base/"windows.swift").write_text("""
import CoreGraphics
import Foundation
let pids = Set(CommandLine.arguments.dropFirst().compactMap { Int($0) })
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],0) as! [[String:Any]]
var seen = Set<Int>()
for w in list {
    guard let pid = w[kCGWindowOwnerPID as String] as? Int, pids.contains(pid),
        w[kCGWindowLayer as String] as? Int == 0,
        let b = w[kCGWindowBounds as String] as? [String:Any],
        let width = b["Width"] as? Double, let height = b["Height"] as? Double,
        width > 400, height > 300 else { continue }
    seen.insert(pid)
    print("WINDOW", pid, w[kCGWindowNumber as String]!, Int(width), Int(height))
}
if seen != pids { exit(1) }
""")
sp.run(["swiftc","windows.swift","-o","windows"],cwd=base,check=True)
windows={}
def check_windows():
    for _ in range(25):
        result=sp.run([base/"windows",*[str(p.pid) for p in windows.values()]],capture_output=True,text=True)
        if result.returncode==0:
            print(result.stdout.strip(),flush=True)
            return
        time.sleep(.1)
    raise RuntimeError("missing application windows")

def read(role,event):
    path=lib/(role+"-"+event)
    for _ in range(500):
        err=lib/(role+"-error")
        if err.exists():raise RuntimeError(err.read_text())
        if path.exists():
            record=json.loads(path.read_text())
            print(windows[role].pid, json.dumps(record,ensure_ascii=False),flush=True)
            assert record["ready"]
            return record
        assert windows[role].poll() is None,role
        time.sleep(.04)
    raise RuntimeError("timeout "+str(path))
def start(role):
    (lib/"role").write_text(role)
    with (base/(role+".log")).open("wb") as log:
        windows[role]=sp.Popen(["sandbox-exec","-f",guard,binary],env=env,cwd=base,start_new_session=True,stdout=log,stderr=log)
    return read(role,"ready")
def phase(key):
    assert all(proc.poll() is None for proc in windows.values())
    (lib/("go-"+key)).write_text("go")
    records=[read(r,key) for r in ("A","B")]
    assert all(proc.poll() is None for proc in windows.values())
    assert main.read_bytes()==copy.read_bytes()
    return records
def stop():
    for proc in windows.values():
        if proc.poll() is None:proc.terminate()
        try:proc.wait(timeout=4)
        except sp.TimeoutExpired:
            proc.kill()
            proc.wait()
    windows.clear()
try:
    for role in ("A","B"):
        assert start(role)["names"]==["海风"]
    check_windows()
    same=phase("same")
    assert sorted(r["reused"] for r in same)==[False,True]
    assert same[0]["selected"]==same[1]["selected"]
    assert len(json.loads(main.read_bytes())["books"])==2
    different=phase("different")
    assert {r["selected"] for r in different}=={"江月","晚钟"}
    before=main.read_bytes()
    books=json.loads(before)["books"]
    assert len(books)==4 and books[0]["chapters"][0]["body"]=="原稿"
    assert [b["localBookId"] for b in books]==[1,2,3,4]
    assert sorted(b["name"] for b in books[2:])==["晚钟","江月"]
    assert len({b["studyProject"]["fingerprint"]["sourceHash"] for b in books[1:]})==3
    switched=phase("switch")
    assert {r["active"] for r in switched}=={"江月","晚钟"}
    assert all(r["status"]=="已保存" and r["ids"]==[1,2,3,4] for r in switched)
    check_windows()
    running=phase("generate")
    assert [r["calls"] for r in running]==[1,0]
    assert [r["other"] for r in running]==[False,True]
    assert all(r["active"]=="江月" and r["progress"][r["names"].index("江月")]=="拆解中" for r in running)
    finished=phase("finish")
    assert all(r["summaries"]==["芦苇映月"] and not r["refresh"] and r["progress"][r["names"].index("江月")]=="已完成" for r in finished)
    assert [r["active"] for r in finished]==["江月","晚钟"]
    assert [r["calls"] for r in finished]==[1,0]
    print("PASS cross-process live status, duplicate suppression, completed analysis and selection",flush=True)
    edited=phase("edit")
    assert all(r["status"]=="已保存" for r in edited)
    before=main.read_bytes()
    latest=json.loads(before)
    assert latest["books"][latest["index"]]["chapters"][0]["body"].endswith("修订。")
    stale=phase("stale")
    assert sum("其他窗口" in r["status"] for r in stale)==1
    assert main.read_bytes()==before
    stop()
    cold=start("cold")
    assert cold["names"]==[b["name"] for b in books] and cold["status"]=="已保存"
    assert main.read_bytes()==copy.read_bytes()==before
    print("PASS same, different, enter both workbenches, edit, stale write, cold reopen",flush=True)
finally:
    stop()
